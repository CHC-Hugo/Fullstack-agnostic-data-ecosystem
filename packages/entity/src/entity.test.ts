import { expect, expectTypeOf, it } from 'vitest';
import { defineEntity, field } from './index.js';
import type { RawOf } from './index.js';

const User = defineEntity('User', {
  id: field.string(),
  name: field.string().from('user_name'),
  email: field.email().from('email_address'),
  phone: field.string().optional(),
  active: field.boolean().default(true),
});

const raw = { id: 'a', user_name: 'Ada', email_address: 'a@example.com' };

it('enforces declared limits and enums before exposing a public profile', async () => {
  const Profile = defineEntity('Profile', {
    id: field.string(), name: field.string().min(2).max(20).from('display_name'),
    level: field.integer().min(0).max(10).default(1),
    status: field.enum(['active', 'inactive']),
  });
  const service = Profile.service({ fetchRaw: async id => ({ id, display_name: id, status: 'active' }) });
  await expect(service.fetch('x')).rejects.toMatchObject({ code: 'INVALID_RAW_ENTITY', path: '$.display_name' });
  const profile = await service.fetch('Ada');
  expectTypeOf(profile.status).toEqualTypeOf<'active' | 'inactive'>();
  expect(profile.level).toBe(1);
});

it('pinpoints the invalid field inside a related provider response', async () => {
  const Social = User.extend({ friends: field.many() });
  const users = Social.service({ fetchRaw: async () => ({ ...raw, friends: ['b'] }) }, {
    friends: async () => [{ ...raw, id: 'b', user_name: 3 }],
  });
  await expect(users.fetch('a', { include: ['friends'] })).rejects.toMatchObject({
    code: 'INVALID_RELATION', path: '$.friends[0].user_name', expected: 'string', actual: 'number',
    help: expect.stringContaining('user_name'),
  });
});

it('exposes an included view as a subscribable service for framework bindings', async () => {
  const Team = defineEntity('Team', {
    id: field.string(), lead: field.one(() => User).from('lead_id'),
  });
  const service = Team.service({ fetchRaw: async id => ({ id, lead_id: 'a' }) }, {
    lead: async () => [raw],
  }).including('lead');
  const states: unknown[] = [];
  await new Promise<void>(resolve => {
    service.subscribe('team', state => {
      if (state.status === 'success') expectTypeOf(state.data!.lead?.name).toEqualTypeOf<string | undefined>();
      states.push([state.status, state.data?.lead?.name]);
      if (state.status !== 'loading') resolve();
    });
  });
  expect(states).toEqual([['loading', undefined], ['success', 'Ada']]);
});

it('rejects broken links, preserves cancellation and validates raw field paths', async () => {
  const Social = User.extend({ friends: field.many() });
  const provider = { fetchRaw: async () => ({ ...raw, friends: ['b'] }) };
  const users = Social.service(provider, { friends: async () => [] });
  await expect(users.fetch('a', { include: ['friends'] })).rejects.toMatchObject({
    code: 'INVALID_RELATION', path: '$.friends',
  });
  const abort = new AbortController();
  const pending = Social.service(provider, { friends: async (_, signal) => {
    expect(signal).toBe(abort.signal);
    abort.abort();
    return [];
  } }).fetch('a', { include: ['friends'], signal: abort.signal });
  await expect(pending).rejects.toMatchObject({ code: 'ABORTED' });
  await expect(Social.service({ fetchRaw: async () => ({ ...raw, friends: [42] }) }).fetch('a'))
    .rejects.toMatchObject({ path: '$.friends[0]', expected: 'string', actual: 'number' });
  if (false) {
    // @ts-expect-error scalar fields cannot be expanded
    await users.fetch('a', { include: ['name'] });
    // @ts-expect-error plain reads have no implicitly expanded friends
    (await users.fetch('a')).friends;
  }
});

it('loads only requested friends in a single batch and never recursively expands cycles', async () => {
  const Social = User.extend({
    friends: field.many().from('friend_ids'),
    manager: field.one(() => User),
  });
  const input: RawOf<typeof Social> = { ...raw, friend_ids: ['b', 'c', 'b'] };
  const calls: string[][] = [];
  const users = Social.service({ fetchRaw: async () => input }, {
    friends: async ids => {
      calls.push(ids);
      return ['c', 'b'].map(id => ({ ...raw, id, friend_ids: ['a'] }));
    },
  });
  const plain = await users.fetch('a');
  expect(plain).not.toHaveProperty('friends');
  expect(calls).toEqual([]);
  const loaded = await users.fetch('a', { include: ['friends', 'manager'] });
  expectTypeOf(loaded.friends[0].name).toEqualTypeOf<string>();
  expectTypeOf(loaded.manager?.email).toEqualTypeOf<string | undefined>();
  expect(calls).toEqual([['b', 'c']]);
  expect(loaded.friends.map(friend => friend.id)).toEqual(['b', 'c', 'b']);
  expect(loaded.friends[0]).not.toHaveProperty('friends');
  expect(loaded.manager).toBeNull();
});

it('maps declared fields and keeps the base service independent of extensions', async () => {
  const Extended = User.extend({ tags: field.array(field.string()), profile: field.object({ bio: field.string() }) });
  const provider = { fetchRaw: async () => ({ ...raw, tags: ['tea'], profile: { bio: 'hello' }, privateKey: 'hidden' }) };
  const user = await User.service(provider).fetch('a');
  expectTypeOf(user.phone).toEqualTypeOf<string | undefined>();
  expectTypeOf(user.active).toEqualTypeOf<boolean>();
  expect(user).toEqual({ id: 'a', name: 'Ada', email: 'a@example.com', active: true });
  expect(await Extended.service(provider).fetch('a')).toEqual({ ...user, tags: ['tea'], profile: { bio: 'hello' } });
  const Public = Extended.omit('email', 'active').pick('id', 'name');
  const view = await Public.service(provider).fetch('a');
  expectTypeOf(view).toEqualTypeOf<{ id: string; name: string }>();
  expect(view).toEqual({ id: 'a', name: 'Ada' });
});
