import { expect, expectTypeOf, it } from 'vitest';
import { defineEntity, field } from './index.js';

const Person = defineEntity('Person', {
  id: field.string(),
  name: field.string(),
  friends: field.many().from('friend_ids'),
  lead: field.one().from('lead_id'),
});

it('uses scoped nested loaders when crossing into a different model', async () => {
  const Team = defineEntity('Team', { id: field.string(), members: field.many(() => Person) });
  const people = { members: {
    load: async () => [{ id: 'b', name: 'Bo', lead_id: 'a' }],
    relations: { lead: async () => [{ id: 'a', name: 'Ada' }] },
  } };
  const provider = { fetchRaw: async () => ({ id: '1', members: ['b'] }) };
  const teams = Team.service(provider, people);
  const selected = teams.including({ members: { include: ['lead'] } });
  const team = await selected.fetch('1');
  expectTypeOf(team.members[0].lead?.name).toEqualTypeOf<string | undefined>();
  expect(team.members[0].lead?.name).toBe('Ada');
  await expect(Team.service(provider, { members: people.members.load }).fetch('1', {
    include: { members: { include: ['lead'] } },
  })).rejects.toMatchObject({ code: 'INVALID_RELATION', path: '$.members.lead' });
});

it('rejects invalid paging and deep cycles before fetching any entity', async () => {
  const calls: string[] = [];
  const service = Person.service({ fetchRaw: async id => { calls.push(id); return { id, name: 'A' }; } });
  const cycle: Record<string, unknown> = {};
  cycle.friends = { include: cycle };
  for (const include of [cycle, { friends: { offset: -1 } }, { lead: { limit: 1 } }, { friends: { limit: 0.5 } }]) {
    await expect(service.fetch('1', { include: include as never })).rejects.toMatchObject({ code: 'INVALID_RELATION' });
  }
  expect(calls).toEqual([]);
  if (false) {
    // @ts-expect-error nested scalars are not relation names
    await service.fetch('1', { include: { friends: { include: ['name'] } } });
    // @ts-expect-error pagination applies only to many
    await service.fetch('1', { include: { lead: { limit: 1 } } });
  }
});

it('pages each parent before loading and batches each requested path across siblings', async () => {
  const calls: string[][] = [];
  const service = Person.service({
    fetchRaw: async id => ({ id, name: 'Ada', friend_ids: ['skip', 'b', 'c', 'later'] }),
  }, {
    friends: async ids => {
      calls.push(ids);
      return [...ids].reverse().map(id => ({ id, name: id, friend_ids: ['skip', 'a', 'later'], lead_id: 'd' }));
    },
    lead: async ids => {
      calls.push(ids);
      return [{ id: 'd', name: 'Dana' }];
    },
  });

  const result = await service.fetch('a', {
    include: { friends: { offset: 1, limit: 2, include: { friends: { offset: 1, limit: 1 }, lead: true } } },
  });
  expectTypeOf(result.friends[0].friends[0].name).toEqualTypeOf<string>();
  expectTypeOf(result.friends[0].lead?.name).toEqualTypeOf<string | undefined>();
  expect(result.friends.map(friend => [friend.id, friend.friends, friend.lead?.name])).toEqual([
    ['b', [{ id: 'a', name: 'a' }], 'Dana'],
    ['c', [{ id: 'a', name: 'a' }], 'Dana'],
  ]);
  expect(calls).toEqual([['b', 'c'], ['a'], ['d']]);
});
