import { createSqliteDocumentStore } from '@faehq/adapter-sqlite';
import SocialMember from './member.mjs';

const { service, repository, disconnect } = SocialMember.adapter(
  createSqliteDocumentStore(':memory:', 'member'),
);
try {
  await repository.create({ id: 'a', display_name: 'Ada', email: 'ada@example.com', friend_ids: ['b'] });
  await repository.create({ id: 'b', display_name: 'Bo', email: 'bo@example.com', friend_ids: ['a'] });

  console.log('Plain', await service.fetch('a'));
  console.log('With friends', await service.fetch('a', { include: ['friends'] }));
} finally {
  await disconnect();
}
