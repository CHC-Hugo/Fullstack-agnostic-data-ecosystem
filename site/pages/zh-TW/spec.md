# 行為規格 v1

此草案記錄現有驗證器的行為。使用 [JSON Schema](/behavior.schema.json) 檢查語法，再依下方規則比對結果。

```json
{
  "version": 1,
  "scenario": "select",
  "steps": [
    {"action":"select","input":"B","expect":{"status":"loading","data":null}}
  ]
}
```

紀錄依序包含每一步的觀察值。配接器收到動作及選用輸入後，驗證器比對動作名稱與觀察到的狀態。

```json
[{"action":"select","state":{"status":"loading","data":null,"error":null}}]
```

每個預期結果都須為非空物件。預設容許額外欄位。缺少欄位與 null 不相等。陣列長度及順序都要一致。指定通過驗證的基準後會完整比對狀態。未知版本需人工審查。路徑索引從 0 起算，步驟編號從 1 起算。

選用的 aliases 以 parent、from、to 宣告允許的欄位搬移。把修正套用到應用程式後，重新擷取紀錄並在不套用映射下驗證。[參考樣本](https://github.com/CHC-Hugo/Fullstack-agnostic-data-ecosystem/tree/main/examples/behavior)。
