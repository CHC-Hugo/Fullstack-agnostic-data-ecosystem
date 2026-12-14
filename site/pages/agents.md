# AI agents and MCP

Build the workspace, then install Python dependencies in an activated virtual environment. The second command starts a temporary stdio client and server.

```bash
python -m pip install -r python/requirements.txt
python python/verify_mcp.py
```

Configure your MCP client with the absolute path to that Python interpreter as command and the absolute path to python/fae_mcp.py as its only argument. [Client configuration](https://github.com/CHC-Hugo/Fullstack-agnostic-data-ecosystem/blob/main/docs/agents/contract-tools.md).

```mermaid
flowchart TD
  get_contract --> compare_contract --> verify_change
  validate_response --> verify_change
  draft_scenario --> Review --> verify_behavior
  verify_behavior --> Fix --> Replay --> verify_change
```

Use synthetic inputs only. Review drafts before reuse. Inspect missing and uncovered in verify_change. A repairable alias still needs a mapper edit and a fresh replay. The server cannot deploy changes or update baselines.

## Machine-readable files

[llms.txt](/llms.txt) · [llms-full.txt](/llms-full.txt) · [API JSON](/api.json) · [Diagnostics JSON](/errors.json) · [Schema](/behavior.schema.json)
