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
node packages/verify/fae.mjs generate schema.json Model new-directory
```

輸入來源二選一。配接器需匯出 perform(action, input)，可選擇提供 dispose()。record 會另存新紀錄。repair 只在重播通過時提出已宣告的別名映射，mapping 套用已審查的規則。自動檢查可加 --json。

verify change 接受 baseline、candidate、consumers，以及含 spec 與 trace 配對的 observations。generate 會將 TypeScript、Python、Java、C# 和 OpenAPI 模型寫入新目錄，支援物件根節點與可空型別組合。限制條件仍需另行驗證。

退出碼 0 表示該指令成功，擷取成功的草稿仍需審核。1 代表破壞性變更或驗證失敗，2 代表需要審查。[執行遷移驗證](./migration.md)。
