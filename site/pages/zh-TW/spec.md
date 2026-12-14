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

## 判讀診斷

使用 `--json` 讀取 `code` 及可用的 `path`、`step`。工具可利用選用的 `reason` 和 `suggestion.kind` 決定下一步。例如 `signed-zero` 搭配 `check-number-normalization` 表示應檢查該欄位的捨入和序列化是否改變負零。修改後請重新比對。

兩個 CLI 讀取檔案時遇到重複鍵或數值溢位都會以退出碼 2 中止，額外欄位也會檢查。重複鍵的 `line` 和 `column` 指向重複位置，`first` 指向第一次出現的位置。請直接傳入原始檔案，預先解析成物件可能已經覆蓋重複鍵。

## 單獨使用 Python

下載 <a href="../fae_behavior.py" download="fae_behavior.py">Python 3.10 以上版本的驗證器</a>和 [MIT 授權](/LICENSE.txt)。只需標準函式庫即可驗證 JSON 紀錄檔。以下從專案根目錄執行，第一行通過，第二行刻意在第 3 步產生 FAE202。

```bash
python python/fae_behavior.py --spec contracts/behavior/switch-user.json --trace examples/behavior/reference.json --json
python python/fae_behavior.py --spec contracts/behavior/switch-user.json --trace examples/behavior/stale.json --json
```

需要完整比對狀態時，加上 `--baseline reference.json`。安裝建置出的 Python wheel 後可使用 `fae-behavior` 指令。執行即時配接器、錄製或提出修復建議時仍使用 Node。

## 跨工具相容規則

1. 使用鍵名不重複的 UTF-8 JSON，避開保留鍵 `__proto__`。數值使用有限的雙精度浮點數，超出安全整數範圍的識別碼請改用字串。數字精確比對，包含正負零。布林值 true 與數字 1 不同。字串不轉換大小寫，也不做正規化。

2. 只接受版本 1。情境、步驟或別名含未知欄位時，應要求審查，不可自動降版。[行為紀錄](/trace.schema.json)必須涵蓋每一步，各筆都要完整。忽略觀察值的額外中繼資料。狀態欄位可為 null。先驗證完整紀錄再比對。

3. 依位置比對。動作錯誤或多出動作時，在動作路徑回報 FAE201，跳過該筆狀態。其他情況遞迴比對預期欄位，包含陣列內的物件。長度不同時，在陣列路徑回報一次 FAE202。長度相同則逐項比對。指定基準時，先確認基準通過情境，再雙向檢查全部狀態鍵。別名不會自動改寫紀錄。

4. 路徑從 `$` 起算。數字索引放在方括號內，ASCII 識別字使用點號，其他鍵名使用方括號包住 JSON 字串，例如 `$[0].state["unit.price"]`。請勿在報告中輸出完整紀錄或憑證。

## 驗證其他實作

下載[附預期結果的案例](/behavior-v1.json)。逐案傳入 spec、trace 和選用的 baseline。檢查 exit 和 diagnostics，不限制診斷順序，但重複次數必須相同。文字、顯示格式與原始碼行列可依實作而異。

| 退出碼 | 結果 | 診斷格式 |
| --- | --- | --- |
| 0 | 通過 | 無 |
| 1 | 行為差異 | [代碼, 步驟, 路徑]，代碼為 FAE201 或 FAE202 |
| 2 | 需要審查 | 不支援的情境用 [FAE002]，無效的紀錄或基準用 [FAE001] |

建置後執行 `npm run verify:conformance` 即可核對兩個驗證器。缺少整筆觀察需審查，已記錄狀態中缺少預期欄位則是行為差異。通過這些案例仍無法保證所有輸入都會產生相同結果。
