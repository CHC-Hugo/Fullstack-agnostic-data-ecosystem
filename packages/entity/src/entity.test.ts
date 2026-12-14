import { expect, expectTypeOf, it } from 'vitest';
import { defineEntity, field } from './index.js';

const User = defineEntity('User', {
  id: field.string(),
  name: field.string().from('user_name'),
  email: field.email().from('email_address'),
  phone: field.string().optional(),
  active: field.boolean().default(true),
});

const raw = { id: 'a', user_name: 'Ada', email_address: 'a@example.com' };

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
