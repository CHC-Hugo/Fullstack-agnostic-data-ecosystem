# Databases

## Start with SQLite

Use Node 22.13+ for a local in-memory database. The synchronous driver can block the event loop. Close resources even when a read fails.

```ts
import { createSqliteAdapter } from '@faehq/adapter-sqlite';
import { createUserEntityService } from '@faehq/core';

const db = createSqliteAdapter();
try {
  await db.repository.create({ id: '1', user_name: 'Ada', email_address: 'ada@example.com' });
  const users = createUserEntityService({ provider: db.provider });
  console.log(await users.fetch('1'));
} finally {
  await db.disconnect();
}
```

## Integration test connections

| Database | Package | Test environment |
| --- | --- | --- |
| PostgreSQL | @faehq/adapter-postgres | FAE_TEST_POSTGRES_URL |
| MySQL / MariaDB | @faehq/adapter-mysql | FAE_TEST_MYSQL_URL |
| MongoDB | @faehq/adapter-mongodb | FAE_TEST_MONGO_URL |
| SQL Server | .NET EF Core | FAE_TEST_SQLSERVER |

Use disposable instances. Initialize the SQL document schema before Order tests. MongoDB creates and drops test databases. Run npm test for Node adapters. The SQL Server fixture runs separately via Python and ASP.NET Core. [Setup scripts and examples](https://github.com/CHC-Hugo/Fullstack-agnostic-data-ecosystem/blob/main/docs/integrations.md).
