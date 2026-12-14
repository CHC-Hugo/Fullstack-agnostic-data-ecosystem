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

## 4. 縮減失敗案例

使用刻意放入金額單位錯誤的購物車範例。請從專案根目錄執行，並使用不存在的輸出檔名。

```sh
node packages/verify/fae.mjs baseline minimize examples/minimize/reviewed.json examples/minimize/reference.mjs examples/minimize/candidate.mjs reduced.json
```

原本 5 步縮成加入商品和讀取金額兩步（原第 2、4 步）。利用回傳的 replay 引數執行 fae，在原始碼目錄可將 fae 換成 node packages/verify/fae.mjs。預期退出碼為 1，路徑 `$[1].state.totalCents` 應為 1500，實際卻是 15。保留原始基準和兩個配接器。

參考版本必須通過。每組步驟都在新程序執行兩次，保留候選版本第一個失敗步驟、錯誤碼、欄位路徑和顯示的實際值。成功代表在這些條件下無法再單獨刪除一步，仍可能有其他更短組合。預設最多比對 64 次，可設為 2 至 1000 次。結果不穩定、次數用盡或重播不完整時，會要求審查並停止輸出。

## 5. 探索使用端讀取的欄位

```sh
node packages/verify/fae.mjs discover examples/discovery/targets.json suggested.json
```

在已安裝 TypeScript 的專案執行。[目標清單](https://github.com/CHC-Hugo/Fullstack-agnostic-data-ecosystem/blob/main/examples/discovery/targets.json)的 file 相對於清單所在目錄，export 指定檔案內匯出的函式，name 代表使用端，scenarios 可選填。第一個參數代表原始資料模型。編譯器採用嚴格 NodeNext 設定，在函式內追蹤 const 別名、解構、索引與部分陣列回呼。

報告會列出原始碼行列。審查 suggested.json 後才交給 migrate plan。最後可加上既有清單，以使用端名稱合併欄位路徑和情境。遇到動態鍵或無法解析的讀取時，退出碼為 2 且不寫出建議。掃描無法證明其他函式和執行期行為都受測，仍須執行完整測試。
