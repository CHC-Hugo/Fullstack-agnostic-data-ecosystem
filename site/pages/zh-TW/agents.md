# AI 助理與 MCP

先建置專案，再啟用 Python 虛擬環境並安裝相依套件。第二行會啟動暫時的 stdio 用戶端與伺服器。

```bash
python -m pip install -r python/requirements.txt
python python/verify_mcp.py
```

將 MCP 用戶端的 command 設為該 Python 直譯器的絕對路徑，唯一引數為 python/fae_mcp.py 的絕對路徑。[設定範例](https://github.com/CHC-Hugo/Fullstack-agnostic-data-ecosystem/blob/main/docs/agents/contract-tools.md)。

```mermaid
flowchart TD
  get_contract --> compare_contract --> verify_change
  validate_response --> verify_change
  draft_scenario --> Review --> verify_behavior
  verify_behavior --> Fix --> Replay --> verify_change
```

只使用合成資料，草稿須先審查。檢查 verify_change 的 missing 與 uncovered。收到 repairable 後仍須修改映射並重新驗證。伺服器無法部署變更或改寫基準。

## 機器可讀檔案

[llms.txt](/llms.txt) · [llms-full.txt](/llms-full.txt) · [API JSON](/api.json) · [Diagnostics JSON](/errors.json) · [Schema](/behavior.schema.json)
