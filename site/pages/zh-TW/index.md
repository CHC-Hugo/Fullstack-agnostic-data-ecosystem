# 用 FAE 驗證重構結果

畫面還顯示 A 的個人資料，使用者就切換到 B。伺服器回傳的 B 資料正確，但載入期間仍看得到 A 的資料。**要怎麼抓到這個問題？** 逐步比對使用者看見的畫面狀態。

## FAE 能檢查什麼

當你或 AI 程式助理改寫了系統的一部分，需要確認使用者依賴的行為都沒變時，就用 FAE。

| 你想知道 | 指令 | 你會得到 |
| --- | --- | --- |
| 新版畫面的狀態和順序跟舊版一樣嗎？ | `fae-verify` | 出錯的步驟、欄位路徑和修正提示 |
| 新舊兩版在相同操作下的行為一樣嗎？ | `fae baseline capture`、`compare` | 與已審核基準的差異，以及兩次執行之間的差異 |
| 這次 API Schema 的變更會影響誰？ | `fae migrate plan` | 不相容的欄位、受影響的使用端，以及要重播的情境 |
| 哪些程式讀了這個欄位？ | `fae discover` | 讀取位置，以建議形式提供，需人工確認 |
| 到底是哪幾步造成失敗？ | `fae baseline minimize` | 仍能重現失敗的最短步驟 |
| 欄位改名了，能對應回來嗎？ | `fae-verify --repair` | 欄位對應建議，確認能讓紀錄通過後才會提出 |
| 紀錄很大或情境很多時怎麼檢查？ | `--stream`、`fae verify suite` | 分批讀取、分頁報告，並沿用未變動且已通過的案例 |

每項檢查都以結束碼表示結果：0 通過，1 行為或契約改變，2 需要人工確認。所有選項請見[命令列參考](./cli.md)。

典型的遷移檢查流程：

1. 從舊版應用程式錄下操作與畫面狀態，存成基準草稿。
2. 由人審核草稿，確認無誤後標記為已審核。
3. 對新版應用程式重播相同的操作。
4. 比對結果：通過，或指出不同的步驟與欄位。

FAE 不是用來開發應用程式的框架，也不取代單元測試。它只檢查情境指定或基準錄下的內容。被驗證的應用程式不需要安裝 FAE，任何能輸出 JSON 的技術棧都適用。用 `npm install -D @faehq/verify` 安裝檢查工具。TypeScript SDK 相關頁面介紹的是參考 SDK，用作範例和測試對象。

## 重現錯誤

從 [GitHub](https://github.com/CHC-Hugo/Fullstack-agnostic-data-ecosystem) 取得專案，準備 Node.js 22.13 以上版本和 npm。以下指令都在專案根目錄執行。待測應用程式可以繼續使用原本的 SDK。

```sh
npm ci
npm run build
node packages/verify/cli.mjs --spec contracts/behavior/switch-user.json --trace examples/behavior/reference.json
node packages/verify/cli.mjs --spec contracts/behavior/switch-user.json --trace examples/behavior/stale.json
```

第一份紀錄會通過。最後一行刻意讓驗證以代碼 1 結束。第 3 步的 `$[2].state.data` 應為 null。切換使用者時應立即清空舊資料，再重新擷取紀錄驗證。只檢查 HTTP 是否成功會漏掉這個過程。

## 選擇下一步

- [比較既有應用與新版本](./migration.md)，從草稿擷取到人工審查及重播。
- [建立型別安全的模型](./entities.md)，保留原有 User 定義並新增好友欄位。
- 查詢[錯誤代碼](./errors.md)或[命令列選項](./cli.md)。
- 讓程式助理讀取[機器可讀的參考資料](./agents.md)。

文件與原始碼同步。導覽列的版本取自專案套件設定，可能尚未發布。
