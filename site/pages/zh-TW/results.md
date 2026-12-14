# 遷移實驗與相容性資料

Black 從 24.10.0 升級至 25.1.0 時，有一項預期中的格式變更。另一項實驗中，使用端檢查抓到了選定的上游測試漏掉的引號錯誤。這項錯誤由實驗刻意植入，沒有發現 Black 本身的新缺陷。

## 哪裡有差異

我們用上游空白設定檔檢查排版、`--check` 退出碼、引號保留及 Unicode 跳脫字元。[2025 年格式規則](https://github.com/psf/black/blob/8a737e727ac5ab2f1d4cf5876720ed276dc8dc4b/CHANGES.md#2510) 將 `\uABCD` 改成 `\uabcd`。只有該輸入對應的新版輸出和退出碼獲准，資料仍標記為 `drift`。

| 兩個版本合計 | Black 測試 | FAE |
| --- | ---: | ---: |
| 抓到強制回傳成功 | 2/2 | 2/2 |
| 抓到忽略保留引號選項 | 0/2 | 2/2 |
| 審核後原版誤報 | 0/2 | 0/2 |
| 六次執行總耗時 | 5.58 秒 | 9.08 秒 |

每版都跑原版及兩個各自只修改一處的副本。上游只跑 `tests/test_black.py -k code_option` 選出的 11 項測試。FAE 每次啟動四個獨立 CLI 程序，耗時包含程序啟動。建議保留上游測試，另補使用者依賴的選項。單次實驗無法推論能節省多少時間。

共用環境準備花了 13.07 秒，包含下載固定版本原始碼與停用建置層快取的 Docker 建置，主機已有基底映像。整合需要兩個轉接器及讀取 `status` 和 `stdout` 的程式（合計 16 行非空白程式碼），另有測試資料和[實驗腳本](https://github.com/CHC-Hugo/Fullstack-agnostic-data-ecosystem/tree/ff8b500e63c35af4d83bb1073f45e61f5ded1dce/benchmarks)。Black 未安裝 FAE SDK。未計算人工工時。

## 涵蓋範圍

[53 組相容性資料](/compatibility.json) · [含植入錯誤的 Black 實驗記錄](/black.json) · [單步重現案例](/minimal.json)

FastAPI、Django、Flask 及 ASP.NET Core 的 Minimal APIs 和 Controllers 各跑兩次九種 HTTP 情境。涵蓋切換使用者、查無資料、額外欄位、欄位改名、型別錯誤、訂閱順序與訂單總額。JavaScript 和 Python 都驗證每份紀錄，HTTP 耗時取兩次擷取與 JS 驗證的平均。

45 組 HTTP 加上 8 組原版 Black，共 52 組通過、1 組已核准差異。非預期、不穩定、略過、不支援與待審均為零。重跑與 16 筆植入錯誤樣本不計入覆蓋數。PR 跑 9 組，每週一和手動執行會上傳新結果，保留這份已審核的快照。

## 從專案根目錄重現

使用 Node 22.13 以上、Python 3.14 虛擬環境、.NET 10 SDK 和 Docker Linux 容器。建置時需連網，執行 Black 時會關閉容器網路。Windows 的 API 路徑要加上 `.exe`。

```bash
npm ci
npm run build
python -m pip install -r python/requirements.txt
python benchmarks/matrix/run.py --smoke
dotnet restore dotnet/Api/Fae.Api.csproj --locked-mode
dotnet build dotnet/Api/Fae.Api.csproj -c Release --no-restore
python benchmarks/black/run.py
python benchmarks/matrix/run.py --dotnet dotnet/Api/bin/Release/net10.0/Fae.Api --pilot
```

完整結果在 `dist/compatibility.json`。以下指令重播從三步縮成一步的引號案例，預期退出碼為 1，差異位於 `$[0].state.stdout`。

```bash
node packages/verify/fae.mjs baseline compare dist/black/minimal.json benchmarks/black/reference.mjs benchmarks/black/candidate.mjs
```
