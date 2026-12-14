# 效能與貢獻指南

## 驗證修改

請先建置。修改服務或儲存庫時，在原始碼旁加入 Vitest 案例驗證外部行為。新增框架配接器應清空舊值、回報錯誤、釋放訂閱，並提供失敗與成功樣本。

```bash
npm run typecheck
npm test
npm run verify:behavior
npm run verify:migration
npm run contract:check
```

## 驗證兩種讀取器

建置後執行以下指令。環境變數 `FAE_SEED` 預設為 `20261214`，設為報告中的 32 位元無號整數可重現同一批案例。

```bash
npm run verify:conformance
npm run verify:differential
npm run verify:properties
npm run verify:mutations
```

依序檢查兩個 CLI 的固定案例與原始 JSON、比對兩種語言在 1,000 組自動產生的情境和一個溢位案例中的判定與差異診斷、驗證 500 組情境的性質，最後對九個各改動一處的 JavaScript 驗證器副本重跑性質測試。分數僅涵蓋這九種改動。無法套用突變或測試程序異常時，工作會失敗。

完整的[遷移實驗](./results)會重新執行 Black，核對 Git 版本、執行批次及 SHA-256。流程必須拒絕刻意破壞的對照組，兩個原版各自選出的 11 項上游測試均須通過。

## 大型紀錄的 CLI 實測

建置後執行 `node scripts/benchmark-stream.mjs`。每組以 10,000 筆合成觀察值精確比對基準，每次啟動新的 Node 程序。下表是五次執行的耗時與程序峰值 RSS 中位數，包含程序啟動、讀取規格和兩份紀錄及輸出 JSON。[下載原始數據](/stream.json)。

| 模式 | ms | 峰值 RSS (MiB) |
| --- | ---: | ---: |
| match-standard | 476.49 | 286.54 |
| match-stream | 344.29 | 89.98 |
| drift-standard | 498.73 | 306.52 |
| drift-stream | 460.17 | 110.25 |
| drift-paged | 368.88 | 89.95 |
| cached-match | 223.55 | 57.91 |

`match` 表示全部一致，`drift` 表示每筆都有差異。`stream` 輸出全部診斷，`paged` 僅輸出前 20 筆。`cached-match` 是只有一項的清單命中快取，仍需讀取全部檔案。這些數字來自單一 Windows 主機，計時範圍與[核心比對實測](./results)不同。

## 量測成本

```bash
npm run check:size
node scripts/benchmark.mjs --json > baseline.json
node scripts/check-performance.mjs baseline.json
```

在相同機器與 Node 版本下執行，暖機後取九輪中位數。以固定上限和基準的 150% 兩者較低值判斷。確認 20 個並發讀取只產生一次共用請求。每個受測核心入口的 gzip 上限為 4 KiB，不含應用程式。

參閱[開發路線圖](https://github.com/CHC-Hugo/Fullstack-agnostic-data-ecosystem/blob/main/docs/verification-roadmap.md)，回報問題時附上可重現的合成資料、預期行為和實際結果。
