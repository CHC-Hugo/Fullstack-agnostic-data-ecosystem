# 用 FAE 驗證重構結果

畫面還顯示 A 的個人資料，使用者就切換到 B。伺服器回傳的 B 資料正確，但載入期間仍看得到 A 的資料。**要怎麼抓到這個問題？** 逐步比對使用者看見的畫面狀態。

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
