import { it, expect } from 'vitest';
import { mkdtemp, rmdir, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { defineEntity, field } from '@faehq/entity';
import { createSqliteDocumentStore, createSqliteRelationStore } from './index.js';

const Person = defineEntity('Person', {
  id: field.string(),
  name: field.string(),
  friends: field.many().from('friend_ids'),
  lead: field.one().from('lead_id'),
});

it('does not overwrite a concurrent edit from a second SQLite connection', async () => {
  const root = await mkdtemp(join(tmpdir(), 'fae-links-'));
  const filename = join(root, 'people.db');
  const open = () => createSqliteRelationStore(filename, 'person', ['friend_ids']);
  const second = Person.adapter(open());
  const first = Person.adapter(open(), {
    friends: async () => {
      await second.repository.link('a', 'friends', 'b');
      return [{ id: 'c', name: 'c' }];
    },
  });
  try {
    for (const id of ['a', 'b', 'c']) await first.repository.create({ id, name: id });
    await expect(first.repository.link('a', 'friends', 'c')).rejects.toMatchObject({
      code: 'INVALID_RELATION', path: '$.friends',
    });
    const value = await second.service.fetch('a', { include: ['friends'] });
    expect(value.friends).toEqual([{ id: 'b', name: 'b' }]);
  } finally {
    await first.disconnect();
    await second.disconnect();
    await unlink(filename);
    await rmdir(root);
  }
});

it('rolls back broken many-to-many writes and removes edges when either endpoint is deleted', async () => {
  const store = createSqliteRelationStore(':memory:', 'person', ['friend_ids']);
  const { repository, service, disconnect } = Person.adapter(store);
  try {
    for (const id of ['a', 'b', 'c']) await repository.create({ id, name: id });
    await repository.link('a', 'friends', 'c');
    await repository.link('a', 'friends', 'b');
    await repository.link('b', 'friends', 'c');
    await repository.link('c', 'friends', 'a');
    const selected = service.including({ friends: { include: ['friends'] } });
    await expect(repository.replace({ id: 'a', name: 'lost', friend_ids: ['b', 'missing'] })).rejects.toThrow();
    expect(await selected.fetch('a')).toEqual({
      id: 'a', name: 'a', friends: [
        { id: 'c', name: 'c', friends: [{ id: 'a', name: 'a' }] },
        { id: 'b', name: 'b', friends: [{ id: 'c', name: 'c' }] },
      ],
    });
    await repository.delete('c');
    expect(await selected.fetch('a')).toEqual({
      id: 'a', name: 'a', friends: [{ id: 'b', name: 'b', friends: [] }],
    });
  } finally {
    await disconnect();
  }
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
