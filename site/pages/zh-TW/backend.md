# 後端服務

## Node 與 SQLite HTTP 範例

```sh
npm run verify:http
```

使用本機合成資料測試新增、查詢、修改、刪除、隔離、分頁、回滾與轉換。請勿用示範的身分標頭做認證。每個 Provider 只供單一授權範圍使用。

## Python 與 ASP.NET Core

啟用 Python 3.14 虛擬環境，驗證 FastAPI、Django 和 Flask。安裝 .NET 10 SDK 後可再驗證 Minimal API 與 MVC 路由。Windows 請為最後的檔名加上 .exe。

```bash
python -m pip install -r python/requirements.txt
python python/verify.py
dotnet restore dotnet/Api/Fae.Api.csproj --locked-mode
dotnet build dotnet/Api/Fae.Api.csproj -c Release --no-restore
python python/verify.py --dotnet dotnet/Api/bin/Release/net10.0/Fae.Api
```

## Java 與 Blazor

使用 Java 21 和 Maven 3.9 以上版本。變更契約後需重新建置。[Blazor 指南](https://github.com/CHC-Hugo/Fullstack-agnostic-data-ecosystem/blob/main/docs/extra-stacks.md)提供瀏覽器和 EF Core 儲存測試。

```bash
mvn -B -q -f examples/spring/pom.xml package
node scripts/check-extra-stacks.mjs --spring-only
```
