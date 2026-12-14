import { it, expect } from 'vitest';
import { defineEntity, field } from '@fae/entity';
import { createSqliteDocumentStore } from './index.js';

const Person = defineEntity('Person', {
  id: field.string(),
  name: field.string(),
  friends: field.many().from('friend_ids'),
  lead: field.one().from('lead_id'),
});

it('preserves concurrent links and rejects a missing target before a document update', async () => {
  const { repository, service, disconnect } = Person.adapter(createSqliteDocumentStore(':memory:', 'person'));
  try {
    for (const id of ['a', 'b', 'c']) await repository.create({ id, name: id });
    await Promise.all([
      repository.link('a', 'friends', 'b'),
      repository.link('a', 'friends', 'c'),
      repository.link('a', 'lead', 'b'),
    ]);
    await repository.link('a', 'friends', 'b');
    await expect(repository.link('a', 'friends', 'absent')).rejects.toMatchObject({
      code: 'INVALID_RELATION', path: '$.friends',
    });
    const selected = service.including('friends', 'lead');
    expect(await selected.fetch('a')).toEqual({
      id: 'a', name: 'a',
      friends: [{ id: 'b', name: 'b' }, { id: 'c', name: 'c' }],
      lead: { id: 'b', name: 'b' },
    });
    await repository.unlink('a', 'friends', 'c');
    await repository.unlink('a', 'lead', 'b');
    expect(await selected.fetch('a')).toMatchObject({ friends: [{ id: 'b' }], lead: null });
  } finally {
    await disconnect();
  }
});
