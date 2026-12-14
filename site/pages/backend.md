# Backend services

## HTTP with Node and SQLite

```sh
npm run verify:http
```

This runs local synthetic scenarios for CRUD, isolation, pagination, rollback and conversions. Never use the demo actor header as authentication. Scope a provider to a single authorization context.

## Python and ASP.NET Core

With Python 3.14 in an active virtual environment, exercise FastAPI, Django and Flask. Add the .NET 10 SDK to test both Minimal API and MVC routes. Append .exe on Windows.

```bash
python -m pip install -r python/requirements.txt
python python/verify.py
dotnet restore dotnet/Api/Fae.Api.csproj --locked-mode
dotnet build dotnet/Api/Fae.Api.csproj -c Release --no-restore
python python/verify.py --dotnet dotnet/Api/bin/Release/net10.0/Fae.Api
```

## Java and Blazor

Use Java 21 and Maven 3.9+. Rebuild after a schema edit. The [Blazor guide](https://github.com/CHC-Hugo/Fullstack-agnostic-data-ecosystem/blob/main/docs/extra-stacks.md) adds browser checks and EF Core storage.

```bash
mvn -B -q -f examples/spring/pom.xml package
node scripts/check-extra-stacks.mjs --spring-only
```
