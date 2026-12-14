# Spring Boot, Blazor and EF Core

Run the commands below from a checkout with Node.js 22.13+, npm, Java 21,
Maven 3.9+, the .NET 10 SDK and Chrome. The fixtures use synthetic data
and temporary loopback ports. They are integration examples for local tests.

```sh
npm ci
npm run build
mvn -B -q -f examples/spring/pom.xml package
node scripts/check-extra-stacks.mjs --spring-only
```

The [Spring Boot application](../examples/spring/src/main/java/example/fae/FaeApplication.java)
packages the reviewed User and Order schemas from `contracts/` and validates
responses using JSON Schema 2020-12. The [shared provider scenario](../contracts/behavior/provider-parity.json)
checks the same TypeScript Entity Service observations as the Python and
ASP.NET Core implementations, including missing records and invalid nested
amounts. Rebuild the jar after editing the contracts.

## Run the browser and database checks

```sh
npm ci --prefix examples/web --ignore-scripts
dotnet publish examples/blazor/Fae.Blazor.csproj -c Release -o examples/blazor/bin/publish
node scripts/check-extra-stacks.mjs
```

The command starts Spring Boot and [Blazor](../examples/blazor/Selection.razor)
in separate processes. Chrome records rendered states while the interactive
server component reads users from Spring Boot, validates the responses in C#
and clears stale data on selection. The runner checks the observations against
[the switch-user scenario](../contracts/behavior/switch-user.json), then
selects a missing user.

The same process hosts [local CRUD endpoints](../examples/blazor/Crud.cs)
for `/users` and `/orders`. The Node HTTP client replays the
[User CRUD scenario](../contracts/behavior/user-crud.json) against EF Core,
including duplicate creation and an invalid patch. A separate Order round
trip checks nested validation, persistence and deletion. The endpoints
exercise single-client interactions. They omit authentication, authorization
and concurrent-write protection. Keep them on loopback.

SQLite is the default. To run against an installed Windows SQL Server LocalDB
instance, use a fresh PowerShell session and a dedicated test server with
permission to create and delete databases.

```powershell
$env:FAE_TEST_SQLSERVER = 'Server=(localdb)\MSSQLLocalDB;Integrated Security=true;TrustServerCertificate=true'
node scripts/check-extra-stacks.mjs
```

The fixture overrides the catalog with a unique `fae_crud_<guid>` name.
It removes the database on normal shutdown. A forced termination can leave
a fixture database behind. The command prints the actual EF Core provider.

Set `FAE_SPRING_URL` to an existing loopback HTTP origin without a trailing
slash when using an external Java process. The caller owns that process.
For a self-contained .NET build, publish to the same output directory and
set `FAE_BLAZOR_EXE` to the absolute executable path. Use `FAE_BROWSER` to
select another installed Playwright Chromium channel.
