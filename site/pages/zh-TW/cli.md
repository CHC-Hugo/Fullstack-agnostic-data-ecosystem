# 命令列工具

建置後可從專案根目錄執行下列入口。安裝驗證套件後，兩個 Node 入口依序可換成 fae-verify 與 fae。

```text
node packages/verify/cli.mjs --spec spec.json (--trace trace.json | --adapter trusted.mjs)
  [--baseline reference.json] [--record new.json] [--json]
  [--repair proposed.json | --mapping approved.json]

node packages/verify/fae.mjs baseline capture actions.json adapter.mjs draft.json
node packages/verify/fae.mjs baseline compare reviewed.json old.mjs new.mjs
node packages/verify/fae.mjs baseline minimize reviewed.json old.mjs new.mjs reduced.json [budget]
node packages/verify/fae.mjs discover targets.json suggested.json [manual.json]
node packages/verify/fae.mjs migrate plan before.json after.json [consumers.json]
node packages/verify/fae.mjs verify change evidence.json
node packages/verify/fae.mjs verify suite cases.json [--cache-dir directory]
node packages/verify/fae.mjs generate schema.json Model new-directory
```

## 大型紀錄與增量驗證

```bash
node packages/verify/cli.mjs --spec contracts/behavior/switch-user.json --trace examples/behavior/stale.json --stream --batch-size 64 --limit 20 --offset 0 --json
node packages/verify/fae.mjs verify suite examples/behavior/suite.json --cache-dir dist/verified
```

第一個指令刻意重現差異，退出碼為 1。`--stream` 逐批讀取原始 JSON 陣列和選用的 `--baseline`，預設每批 64 筆。指定 `--batch-size` 或 `--limit` 也會啟用串流。此模式只接受錄製好的紀錄，無法搭配配接器、錄製、映射或修復。規格仍完整載入，單筆很大的觀察值仍需足夠記憶體。

`--limit` 限制保留的診斷筆數，`--offset` 從 0 起算，需同時指定上限。依照 `page.hasMore` 增加偏移量，每次都會從頭檢查整份紀錄。即使該頁為空，仍以全部差異判定退出碼。未設上限時保留所有診斷。

第二個指令讀取情境清單。每項需要唯一的 `id`、`spec`、`trace`，可另加 `baseline`。相對路徑從清單目錄解析。每個情境最多列出 20 筆診斷。再次執行時，只有內容與驗證器指紋都相同的成功情境會回報 `reused: true`。仍會讀檔計算 SHA-256。程式碼變動後請先重新錄製紀錄。只使用可信任的本機快取目錄，省略 `--cache-dir` 即可強制重跑全部情境。

## 其他指令

輸入來源二選一。配接器需匯出 perform(action, input)，可選擇提供 dispose()。record 會另存新紀錄。repair 只在重播通過時提出已宣告的別名映射，mapping 套用已審查的規則。自動檢查可加 --json。

verify change 接受 baseline、candidate、consumers，以及含 spec 與 trace 配對的 observations。generate 會將 TypeScript、Python、Java、C# 和 OpenAPI 模型寫入新目錄，支援物件根節點與可空型別組合。限制條件仍需另行驗證。

退出碼 0 表示該指令成功，擷取成功的草稿仍需審核。1 代表破壞性變更或驗證失敗，2 代表需要審查。[執行遷移驗證](./migration.md)。
