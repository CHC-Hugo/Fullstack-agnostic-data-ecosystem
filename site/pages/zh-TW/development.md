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

## 量測成本

```bash
npm run check:size
node scripts/benchmark.mjs --json > baseline.json
node scripts/check-performance.mjs baseline.json
```

在相同機器與 Node 版本下執行，暖機後取九輪中位數。以固定上限和基準的 150% 兩者較低值判斷。確認 20 個並發讀取只產生一次共用請求。每個受測核心入口的 gzip 上限為 4 KiB，不含應用程式。

參閱[開發路線圖](https://github.com/CHC-Hugo/Fullstack-agnostic-data-ecosystem/blob/main/docs/verification-roadmap.md)，回報問題時附上可重現的合成資料、預期行為和實際結果。
