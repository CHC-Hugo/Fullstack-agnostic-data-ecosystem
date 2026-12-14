# 資料庫

## 先用 SQLite

以 Node 22.13 以上版本建立記憶體資料庫。同步驅動程式可能阻塞事件迴圈。讀取失敗時也要釋放資源。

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

## 整合測試連線

| Database | Package | Test environment |
| --- | --- | --- |
| PostgreSQL | @faehq/adapter-postgres | FAE_TEST_POSTGRES_URL |
| MySQL / MariaDB | @faehq/adapter-mysql | FAE_TEST_MYSQL_URL |
| MongoDB | @faehq/adapter-mongodb | FAE_TEST_MONGO_URL |
| SQL Server | .NET EF Core | FAE_TEST_SQLSERVER |

請使用可丟棄的測試環境。Order 測試前先建立 SQL 文件資料表。MongoDB 測試會建立及刪除測試資料庫。Node 配接器用 npm test 驗證，SQL Server 另以 Python 和 ASP.NET Core 執行。[初始化與連線範例](https://github.com/CHC-Hugo/Fullstack-agnostic-data-ecosystem/blob/main/docs/integrations.md)。
