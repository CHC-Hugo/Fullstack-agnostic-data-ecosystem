# 核心概念與架構

## 系統邊界

```mermaid
flowchart LR
  UI --> Adapter --> Service[Entity Service]
  Service --> Provider --> API --> Storage
  Repository --> Storage
```

前端配接器把選取動作轉為框架狀態。Entity Service 驗證原始輸入，再轉成應用程式的資料模型。Provider 依 ID 讀取資料，Repository 負責持久化操作。本機資料庫配接器能同時實作兩者，省去 HTTP 層。

## 模組依賴

```mermaid
flowchart TD
  UI[React / Vue / Angular / Svelte] --> Core
  Entity --> Core
  Entity --> Zod
  HTTP --> Core
  DB[Database adapters] --> Core
  CLI --> Verify --> Zod
```

通用服務透過結構型別接收解析器，驗證函式庫留在模型層。驗證 CLI 可直接讀取獨立應用程式輸出的 JSON。

## 讀取生命週期

```mermaid
sequenceDiagram
  participant App
  participant Service
  participant Provider
  App->>Service: fetch(id)
  Service->>Provider: fetchRaw(id)
  Provider-->>Service: raw
  Service->>Service: validate and map
  Service-->>App: entity or error
```

可攜契約描述 Provider 回傳的原始資料。像 totalCents 這類衍生值需另做行為驗證。詳見[架構決策紀錄](https://github.com/CHC-Hugo/Fullstack-agnostic-data-ecosystem/tree/main/docs/adr)。
