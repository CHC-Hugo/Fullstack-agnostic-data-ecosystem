# 比對新舊系統

## 1. 擷取草稿

完成[快速開始](./index.md)後，以獨立 HTTP 用戶端作為舊版本。子程序繼承你的環境，請只執行可信任的配接器。動作輸入與所選欄位會寫入檔案，請使用合成資料。

```sh
node packages/verify/fae.mjs baseline capture examples/behavior/switch-user.actions.json examples/external/adapter.mjs draft.json
```

兩個全新程序的結果必須一致。每個配接器都要自行重設測試資料，並在 15 秒內完成。用點號路徑選取純量值，例如 data.id。驗證陣列時請[手寫規格](./spec.md)。

## 2. 審查與比對

逐一確認預期結果、測試資料與版本。核准後另存為 reviewed.json，將最外層 status 改為 reviewed。透過版本控制審查後續修改。

```sh
node packages/verify/fae.mjs baseline compare reviewed.json examples/external/adapter.mjs examples/behavior/fae.mjs
```

先查看 reference 和 candidate 是否各自符合審查過的基準，再看 differences。兩個版本可能同時犯相同錯誤。此例檢查身分和載入狀態，沒有涵蓋電子郵件欄位改名。

## 3. 規劃契約變更

```mermaid
flowchart LR
  Schema --> Impact --> Replay
  Replay --> Review --> Rollout
  Review --> Rollback
```

```sh
npm run contract:export -- examples/order-breaking.mjs dist/breaking.json
node packages/verify/fae.mjs migrate plan contracts/order.v1.json dist/breaking.json examples/consumers.json
```

預期退出碼為 1。將 cents 改成字串會透過使用端清單選出 order-total 情境。上線期間保留舊欄位、回填資料，確認新舊讀取端都通過後再移除。計畫不執行 SQL，也不會自動找出未宣告的使用端。
