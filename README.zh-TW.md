# FAE — Framework-Agnostic Equivalence

[English](./README.md) · **繁體中文** · [技術文件](https://chc-hugo.github.io/Fullstack-agnostic-data-ecosystem/zh-TW/)

**驗證重寫或遷移後，API 契約與應用程式行為是否維持一致。**

AI 程式助理讓重寫前端、後端或資料層變得很便宜，但要證明新版本的行為和舊版一樣，成本並沒有跟著降低。假設使用者從 A 切換到 B。即使 API 回傳的 JSON 完全正確，畫面仍可能在載入期間短暫顯示 A 的個人資料。FAE 同時檢查回應格式與畫面狀態的變化順序，並為每個差異附上失敗步驟、欄位路徑和修正提示。你可以在 CI 執行檢查，也可以把報告交給 AI 程式助理。被驗證的應用程式不需要採用 FAE。

![CI](https://github.com/CHC-Hugo/Fullstack-agnostic-data-ecosystem/actions/workflows/ci.yml/badge.svg)

[FAE 能檢查什麼](#fae-能檢查什麼) · [快速開始](#快速開始) · [比對兩個實作](#比對兩個實作) · [契約變更](#測試契約變更) · [參考 SDK](#參考-sdk)

## FAE 能檢查什麼

當你或 AI 程式助理改寫了系統的一部分，需要確認使用者依賴的行為都沒變時，就用 FAE。

| 你想知道 | 指令 | 你會得到 |
| --- | --- | --- |
| 新版畫面的狀態和順序跟舊版一樣嗎？ | `fae-verify` | 出錯的步驟、欄位路徑和修正提示，例如「第 3 步仍顯示上一位使用者的資料」 |
| 新舊兩版在相同操作下的行為一樣嗎？ | `fae baseline capture`、`fae baseline compare` | 與已審核基準的差異，以及兩次執行之間的差異 |
| 這次 API Schema 的變更會影響誰？ | `fae migrate plan` | 不相容的欄位、受影響的使用端，以及要重播的情境 |
| 哪些程式讀了這個欄位？ | `fae discover` | 讀取位置，以建議形式提供，需人工確認 |
| 到底是哪幾步造成失敗？ | `fae baseline minimize` | 仍能重現失敗的最短步驟 |
| 欄位改名了，能對應回來嗎？ | `fae-verify --repair` | 欄位對應建議，確認能讓紀錄通過後才會提出 |
| 紀錄很大或情境很多時怎麼檢查？ | `--stream`、`fae verify suite` | 分批讀取、分頁報告，並沿用未變動且已通過的案例 |

每項檢查都以結束碼表示結果：0 通過，1 行為或契約改變，2 需要人工確認。可以在 CI 執行，也可以把 JSON 報告交給 AI 程式助理。

```text
舊版 ── 錄下操作與狀態 ──▶ 基準草稿 ── 人工審核 ──▶ 已審核基準
                                                      │
新版 ── 重播相同操作 ────────────────────────────────▶ 比對 ──▶ 通過，或指出不同的步驟與欄位
```

FAE 不是用來開發應用程式的框架，也不取代單元測試。它只檢查情境指定或基準錄下的內容，所以如果金額從「分」改成「元」而兩者都是數字，它無法察覺。被驗證的應用程式不需要安裝 FAE，任何能輸出 JSON 的技術棧都適用。

這個專案最初是 TypeScript 資料 SDK。那些程式碼保留為[參考 SDK](#參考-sdk)，作為範例和測試對象。對外發布的只有 [`@faehq/verify`](https://www.npmjs.com/package/@faehq/verify)。

## 快速開始

準備 Node.js 22.13 以上版本，在一個空資料夾開啟終端機。下列指令會下載一個[情境](contracts/behavior/switch-user.json)和兩份狀態紀錄，再用 npm 上的 [`@faehq/verify`](https://www.npmjs.com/package/@faehq/verify) 逐一檢查。無須下載專案、資料庫、環境檔或 API 金鑰，也不必在應用程式中安裝 FAE SDK。

~~~sh
curl -fsSL -O https://raw.githubusercontent.com/CHC-Hugo/Fullstack-agnostic-data-ecosystem/main/contracts/behavior/switch-user.json -O https://raw.githubusercontent.com/CHC-Hugo/Fullstack-agnostic-data-ecosystem/main/examples/behavior/reference.json -O https://raw.githubusercontent.com/CHC-Hugo/Fullstack-agnostic-data-ecosystem/main/examples/behavior/stale.json
npx -p @faehq/verify fae-verify --spec switch-user.json --trace reference.json
npx -p @faehq/verify fae-verify --spec switch-user.json --trace stale.json
~~~

第一份紀錄會通過。第二份會刻意以結束碼 1 結束，因為第 3 步切換到 B 時，畫面仍保留 A 的資料。修正方式是在開始載入 B 時先清空舊資料。

~~~text
error[FAE202]: Behavior differs from switch-user
  --> stale.json:4:50
   = step 3: select
   |
   | $[2].state.data
   |            ^^^^
   = expected: null
   = actual: object
   = help: Clear the previous result before exposing a new selection.
~~~

加上 `--json` 可取得供程式讀取的報告。預設只比對情境指定的步驟與欄位。需要比對每個狀態的所有欄位時，用 `--baseline` 指定已通過情境檢查的參考紀錄。

以下各節使用這個專案裡的檔案。請先下載專案，在根目錄執行 `npm ci` 和 `npm run build`。

## 比對兩個實作

不必先寫預期結果，可以直接從既有的測試開始。執行 `npm run build` 後，依照這份[動作清單](examples/behavior/switch-user.actions.json)，從[獨立的 HTTP 用戶端](examples/external/app.mjs)擷取行為基準草稿。

```sh
node packages/verify/fae.mjs baseline capture examples/behavior/switch-user.actions.json examples/external/adapter.mjs draft.json
```

逐步確認預期結果，另存成 `reviewed.json`。確認行為正確後，將最外層的 `status` 從 `draft` 改為 `reviewed`，再用同一份基準比對兩個用戶端：一個是獨立的 HTTP 用戶端，另一個以參考 SDK 實作。

```sh
node packages/verify/fae.mjs baseline compare reviewed.json examples/external/adapter.mjs examples/behavior/fae.mjs
```

兩次執行都必須符合審查過的情境，而且彼此一致，結束碼才會是 0。結束碼 1 代表行為有差異。結束碼 2 代表需要人工檢查，例如缺少觀察結果或配接器當掉。請使用可信任的配接器與合成測試資料。範例檢查狀態、使用者 ID 及資料清空時機。電子郵件不在這次的[指定欄位](docs/behavior-verification.md#capture-and-compare)內。

依序執行 `npm run build` 和 `npm run verify:behavior`，即可同時測試 SDK 和獨立的原生 JavaScript HTTP 用戶端。範例會先驗證建議的欄位映射，再啟動全新的用戶端，以原始情境確認修正結果。

## 測試契約變更

執行 `npm ci` 後，在根目錄執行下列指令。第一個指令會建置核心、匯出 User 和 Order，再與 [`contracts/`](contracts/) 內的 v1 基準比對。最後一個指令刻意將金額型別從數字改為字串，預期結束碼為 1。

```bash
npm run contract:check
npm run contract:export -- examples/order-breaking.mjs dist/breaking.json
npm run contract:diff -- contracts/order.v1.json dist/breaking.json
# error[FAE101] at $.items[].cents, expected number, actual string
```

### 相容性判定

CI 會將 User 和 Order 與 v1 基準比對。若要納入新契約，先將審查過的基準加入版本控制，再把匯出和比對指令加入 `contract:check`。基準檔和新產生的候選檔應分開存放。若確實需要破壞相容性的變更，先規劃遷移方式再更換基準。

| 結束碼 | 意義 |
| --- | --- |
| 0 | 符合目前的相容性規則。允許額外欄位的物件可以新增選填欄位。 |
| 1 | 新舊版本並存時可能出錯。移除欄位、新增必填欄位或變更必填狀態、型別、數值範圍、列舉內容、額外欄位規則都會阻擋 CI。 |
| 2 | 需要人工檢查。檔案無效或含有不支援的 Schema 關鍵字時也會阻擋 CI。 |

工具會逐層檢查物件、陣列與基本型別。移除選填欄位、變更聯集分支、正規表示式、格式或預設值都會標示風險。字串列舉的順序不影響結果。循環或外部參照、空列舉、無解的數值範圍和保留鍵 `__proto__` 需要人工檢查。即使通過比對，仍可能有金額從「分」改成「元」等語意差異。

## 檢查 User API 回應

每個檔案存放一筆 JSON 回應。安裝後從專案根目錄執行下列指令。

```bash
npm run check:user -- examples/user.json
npm run check:user -- examples/user-renamed.json
```

第一份檔案含有額外欄位，仍可通過。第二份把 `email_address` 改為 `email`，預期會失敗。一次可以傳入多個檔案路徑，只要有一筆驗證失敗，結束碼就會是 1。

內建 User 服務在轉換前會檢查 `id`、`user_name`、`email_address` 是否都是字串。格式錯誤時，`fetch` 會回報 `INVALID_USER_RAW`，`subscribe` 會依序送出 `loading`、`error`。內建範例會忽略額外欄位，且只檢查電子郵件的型別。如果需要檢查地址格式，可以使用參考 SDK 的 `field.email()`。未指定契約的服務和直接呼叫 Repository 的行為維持不變。

核心建置時，會把同一份欄位定義輸出成 JSON Schema 2020-12，位置在 `packages/core/dist/user-raw.schema.json`。其他技術棧可使用這份檔案或套件路徑 `@faehq/core/user-raw.schema.json` 驗證已取得的回應。檢查結果只涵蓋提供的樣本。

## 依需求選擇教學

| 我想做什麼 | 從這裡開始 |
| --- | --- |
| 驗證沒有採用 SDK 的既有應用程式 | [錄製狀態或執行可信任的配接器](docs/behavior-verification.md) |
| 規劃契約遷移並驗收受影響的功能 | [遷移計畫、模型產生與行為驗證](docs/toolchain.md) |
| 在部署前找出欄位改名或型別變更 | [比對不同版本的 JSON Schema](#測試契約變更) |
| 檢查 AI 修改程式碼後的結果 | [透過 MCP 取得診斷並重播允許的欄位映射](docs/agents/contract-tools.md) |
| 測試 Spring Boot 或 Blazor | [重播共用驗收情境](docs/extra-stacks.md) |
| 在 SDK 模型新增欄位或關聯 | [宣告模型並按需載入好友](docs/entity-declarations.md) |
| 載入多層好友或修改關聯 | [分頁、批次載入與 SQLite 關聯表](docs/relations.md) |
| 讓 React、Vue、Angular、Svelte 共用資料讀取與選取邏輯 | [使用參考 SDK](#參考-sdk) |

## 套件與工具

npm 的 `@fae` scope 屬於其他發布者，所以 npm 套件改用 `@faehq`。CLI 指令 `fae`、`fae-verify`，PyPI 的 `fae-contracts` 和 NuGet 的 `FAE.Contracts` 名稱不變（[ADR 18](docs/adr/0018-rename-to-faehq-scope.md)）。

| 套件 | 角色 | 狀態 | 用途 |
| --- | --- | --- | --- |
| `@faehq/verify` | 驗證 | 本機工作區 | [獨立行為驗證](docs/behavior-verification.md)、擷取基準、成對比較、[遷移計畫與模型產生](docs/toolchain.md) |
| 跨語言契約 | 驗證 | 原型 | 匯出 User 與自訂模型的 JSON Schema，檢查相容性 |
| [Python MCP 伺服器](docs/agents/contract-tools.md) | 驗證 | 本機範例 | 提供 AI 程式助理契約、診斷、行為驗證與修復建議工具 |
| [.NET 10 驗證器](docs/integrations.md#net-10) | 驗證 | 本機範例 | 用 C# 或標準輸入比對 User、Order 與內嵌的 v1 契約 |
| [ASP.NET Core 與 EF Core](docs/integrations.md#aspnet-core-and-ef-core) | 驗證 | 整合範例 | 在 SQLite 或 SQL Server 上比較 Minimal API、Controllers 與三種 Python 框架的讀取行為 |
| `@faehq/core` | 參考 SDK | 可用 | Entity Service、型別、轉換、User 範例與 `CoreDataService` 相容介面 |
| `@faehq/entity` | 參考 SDK | 本機工作區 | 欄位宣告、欄位選取、關聯載入、JSON Schema 匯出 |
| `@faehq/order` | 參考 SDK | 本機工作區 | 四種資料庫的[訂單服務與儲存](docs/integrations.md#orders) |
| `@faehq/http` | 參考 SDK | 本機工作區 | [HTTP 資料來源與 Node SQLite API](docs/http.md) |
| `@faehq/adapter-mysql` | 參考 SDK | 可用 | MySQL 的 `UserRepository` 和 `UserDataProvider` |
| `@faehq/adapter-mongodb` | 參考 SDK | 可用 | MongoDB 的 `UserRepository` 和 `UserDataProvider` |
| `@faehq/adapter-postgres` | 參考 SDK | 本機工作區 | PostgreSQL 連線池或已連線的用戶端 |
| `@faehq/adapter-sqlite` | 參考 SDK | 本機工作區 | Node.js 內建 SQLite，支援檔案和記憶體 |
| `@faehq/react` | 參考 SDK | 可用 | `useFaeEntity`、`useUser`、`FaeProvider` |
| `@faehq/vue` | 參考 SDK | 可用 | `useFaeEntity`、`useUser`、`FaeProvider` 和外掛 |
| `@faehq/angular` | 參考 SDK | 可用 | `useFaeEntity`、`useUser`、`provideFae` |
| `@faehq/svelte` | 參考 SDK | 本機工作區 | Svelte 5 store 與 User context |
| 後端執行環境配接器 | — | 暫緩 | Node、Java、Python、.NET 的正式套件 |

## 參考 SDK

驗證不一定要使用 TypeScript SDK。SDK 實作了共用情境所描述的行為，例如清空舊的選取結果、取消過時的請求和驗證原始輸入，也是 TypeScript 應用程式產生狀態紀錄最簡單的方式。FAE 從 SDK 優先轉向驗證優先的原因，請見 [ADR 17](docs/adr/0017-migration-verification-first.md)。

### SDK 快速開始

準備 Node.js 22.13 以上版本和 npm，再依序執行下列指令。範例使用記憶體內的 SQLite，無須另外架設資料庫、設定環境檔或申請 API 金鑰。

```sh
npm ci
npm run build
node examples/friends.mjs
```

你會看到兩次查詢 Ada 的結果。第一次沒有 `friends` 欄位，第二次會列出好友 Bo。雖然 Bo 的好友名單裡也有 Ada，查詢只會展開一層。

### 加入好友欄位

[Member 宣告](examples/member.mjs)會將資料來源的 `display_name` 對應到程式裡的 `name`。需要好友功能時，用 `extend()` 建立新模型，原本的 `Member` 保持不變。

```js
import { defineEntity, field } from '@faehq/entity';

const Member = defineEntity('Member', {
  id: field.string(),
  name: field.string().from('display_name'),
  email: field.email(),
  phone: field.string().optional(),
});

const SocialMember = Member.extend({
  friends: field.many().from('friend_ids'),
});
```

[完整範例](examples/friends.mjs)把好友 ID 存在 `friend_ids`。下面兩次查詢使用同一個服務，只有第二次會批次讀取好友資料。

```js
const plain = await service.fetch('a');
const social = await service.fetch('a', { include: ['friends'] });
console.log(plain.name, social.friends[0].name); // Ada Bo
```

**自己動手試試看。** 在 [`examples/friends.mjs`](examples/friends.mjs) 中，找到寫入 Ada 的那一行，在 `display_name: 'Ada',` 後面加上 `phone: '123',`，再執行 `node examples/friends.mjs`。兩次結果都會顯示電話號碼。更多欄位型別、訂閱、自訂資料來源和儲存方式請見[模型宣告指南](docs/entity-declarations.md)。

用下列指令匯出原始輸入的 JSON Schema，讓 [Python 或 .NET](docs/entity-declarations.md#share-the-raw-contract) 載入同一份契約。

```sh
npm run contract:export -- examples/member.mjs dist/member.json
```

### SDK 架構

```mermaid
flowchart TB
    subgraph databases [Database Adapters]
        MySQL[MySQL]
        MongoDB[MongoDB]
        PostgreSQL[PostgreSQL]
        SQLite[SQLite]
    end

    subgraph api [Consumer API - your code]
        Routes[HTTP routes / BFF]
    end

    subgraph core ["@faehq/core"]
        Entity[Entity and Raw Entity]
        EntityService[Entity Service]
        Transform[toEntity transforms]
    end

    subgraph frontends [Frontend Adapters]
        React[React]
        Vue[Vue]
        Angular[Angular]
        Svelte[Svelte]
    end

    databases -->|"Repository + Data Provider"| api
    api -->|Data Provider or DIY HTTP provider| EntityService
    EntityService --> frontends
    Entity --> EntityService
    Transform --> EntityService
```

資料庫配接器應在自己的伺服器 API 中使用。[Python 範例](docs/integrations.md#python-providers-and-coding-agents)會用共用的契約驗證 FastAPI、Django 和 Flask 的回應。設計細節請見[領域用語](CONTEXT.md)和[架構決策紀錄](docs/adr/)。

### 自訂原始資料模型

如果已經使用 Zod，可以直接用 Zod 4.6 的 Schema 推導資料轉換函式的輸入型別，並驗證資料來源的回應。核心接受具備 `safeParseAsync` 的解析器。需要匯出時，解析器還須提供 `toJSONSchema` 方法。

指定契約後，若資料格式錯誤，`fetch` 會以 `INVALID_RAW_ENTITY` 拒絕請求，`subscribe` 會送出錯誤狀態。驗證通過後，`toEntity` 會收到解析完成的資料。

```ts
import { createEntityService, toRawSchema } from '@faehq/core';
import { z } from 'zod';

const contract = z.object({ id: z.string(), total_cents: z.number() });
const orders = createEntityService({
  contract,
  provider: {
    async fetchRaw(id, signal): Promise<unknown> {
      const response = await fetch(`/orders/${encodeURIComponent(id)}`, { signal });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return response.json();
    },
  },
  toEntity: raw => ({ id: raw.id, total: raw.total_cents / 100 }),
});
const schema = toRawSchema(contract);
```

使用 CLI 匯出時，請參考 [order.mjs](examples/order.mjs)，把模型定義設為可信任本機模組的預設匯出。指令會執行該模組，並覆寫指定的輸出檔。匯出的 Schema 描述 JSON 輸入，部分自訂驗證和轉換只能在執行期間生效。

### 使用教學

以下片段示範如何整合。範例中的 `myApi`、`myProvider` 和應用程式元件請換成自己專案的實作。資料庫設定、瀏覽器測試、Python、.NET 與 MCP 請見[整合指南](docs/integrations.md)。資料庫帳號密碼應留在伺服器端。

#### Entity Service（建議使用）

使用 `fetch` 依 ID 讀取單筆資料，或用 `subscribe` 接收一次載入過程中的狀態。

```typescript
import { createEntityService, createUserEntityService } from '@faehq/core';

// Official User example
const users = createUserEntityService();
const user = await users.fetch('1');

const unsubscribe = users.subscribe('1', (state) => {
  // state: AsyncState<UserEntity> — loading | success | error
});

// Any custom Entity
const orders = createEntityService({
  provider: { fetchRaw: (id) => myApi.getOrderRaw(id) },
  toEntity: (raw) => ({ id: raw.id, total: raw.total_cents / 100 }),
});
```

`subscribe` 會先送出 `loading`，接著送出 `success` 或 `error`，完成後就結束。清單、篩選與寫入由 Repository 負責。

#### 選取與取消

React、Vue、Angular 與 Svelte 對選取 ID 的狀態處理一致。切換到新 ID 時進入 `loading`，並清空資料與錯誤。空字串、`null` 或 `undefined` 會回到 `idle`。發生錯誤時清空資料。變更或清除 ID、解除綁定時都會取消前一次訂閱。即使從 A 切換至 B 再切回 A，較晚抵達的舊回應也無法覆寫目前結果。

每個訂閱都有自己的 `AbortSignal`。將 `fetchRaw` 或 `fetchRawUser` 的第二個參數傳給 HTTP 用戶端，取消訂閱時就能中止傳輸。資料來源若忽略訊號，服務仍會捨棄晚到的結果。直接讀取時使用 `service.fetch(id, signal)`，取消後會在資料來源完成時回報 `ABORTED`。

#### CoreDataService（相容介面）

既有 User 程式碼可以繼續使用這個包裝介面。新程式建議使用 Entity Service。

```typescript
import { CoreDataService } from '@faehq/core';

const service = new CoreDataService();
const user = await service.fetchUser('1');
// same as service.user.fetch('1')
```

#### 預設模擬資料來源

省略 Data Provider 時，核心會從記憶體讀取 Alice 和 Bob 的模擬資料，方便直接試用前端配接器。程式結束後資料不會保留。

#### React 配接器

```tsx
import { CoreDataService } from '@faehq/core';
import { FaeProvider, useUser, useFaeEntity } from '@faehq/react';

function UserProfile({ id }: { id: string }) {
  const { status, data, error } = useUser(id);

  if (status === 'loading') return <p>Loading…</p>;
  if (status === 'error') return <p>{error?.message}</p>;
  if (!data) return null;

  return (
    <div>
      <h1>{data.name}</h1>
      <p>{data.email}</p>
    </div>
  );
}

export function App() {
  return (
    <FaeProvider>
      <UserProfile id="1" />
    </FaeProvider>
  );
}

// Custom provider (e.g. MySQL / MongoDB Data Provider on the server, or DIY HTTP)
const service = new CoreDataService({ provider: myProvider });

export function AppWithCustomService() {
  return (
    <FaeProvider service={service}>
      <UserProfile id="1" />
    </FaeProvider>
  );
}
```

| 匯出項目 | 用途 |
| --- | --- |
| `useFaeEntity(service, id)` | 連接任意 Entity Service |
| `useUser(id)` | 以 `useFaeEntity` 實作的 User 範例 |
| `FaeProvider` | 注入 User 使用的 `CoreDataService` |
| `useFaeService()` | 取得注入的服務 |

自訂模型可以直接將 `EntityService` 傳給 `useFaeEntity`，無須註冊到 Provider。

#### Vue 配接器

```ts
import { createApp } from 'vue';
import { createFaePlugin, useUser } from '@faehq/vue';

const app = createApp(App);
app.use(createFaePlugin());
app.mount('#app');

// in a component setup():
const state = useUser('1');
```

Vue 提供 `useFaeEntity`、`useUser` 和 Provider／外掛，選取行為與 React 一致。

#### Angular 配接器

```ts
import { bootstrapApplication } from '@angular/platform-browser';
import { provideFae, useUser } from '@faehq/angular';

bootstrapApplication(AppComponent, {
  providers: [provideFae()],
});

// in an injection context:
const state = useUser('1');
```

Angular 透過 `useFaeEntity`、`useUser`、`provideFae` 和 `useFaeService` 提供相同的選取行為。

#### Svelte 5 配接器

```svelte
<script>
  import { writable } from 'svelte/store';
  import { userStore } from '@faehq/svelte';
  const id = writable('1');
  const state = userStore(id);
</script>

<button onclick={() => id.set('2')}>Next</button>
<output>{$state.data?.name ?? $state.status}</output>
```

自訂模型可使用 `entityStore(service, id)`。

#### MySQL 配接器

先執行 [mysql.sql](packages/adapter-mysql/schema/mysql.sql) 建立資料表，再從伺服器端讀取資料。

```typescript
import { CoreDataService } from '@faehq/core';
import { createMysqlAdapter, mysqlConfigFromEnv } from '@faehq/adapter-mysql';

const { provider, repository, disconnect } = createMysqlAdapter(mysqlConfigFromEnv());

const service = new CoreDataService({ provider });
const user = await service.fetchUser('1');

const all = await repository.findAll();

await disconnect();
```

| 環境變數 | 預設值 | 用途 |
| --- | --- | --- |
| `MYSQL_HOST` | `localhost` | 主機 |
| `MYSQL_PORT` | `3306` | 連接埠 |
| `MYSQL_USER` | `root` | 帳號 |
| `MYSQL_PASSWORD` | 空字串 | 密碼 |
| `MYSQL_DATABASE` | `fae` | 資料庫名稱 |
| `MYSQL_TABLE` | `users` | 使用者資料表名稱 |

#### MongoDB 配接器

文件使用原始資料欄位名稱 `user_name` 和 `email_address`，讓 MongoDB 與 MySQL 提供相同的輸入格式。

```typescript
import { createUserEntityService } from '@faehq/core';
import { createMongodbAdapter, mongodbConfigFromEnv } from '@faehq/adapter-mongodb';

const { provider, repository, disconnect } = createMongodbAdapter(mongodbConfigFromEnv());

const users = createUserEntityService({ provider });
const user = await users.fetch('1');

await disconnect();
```

| 環境變數 | 預設值 | 用途 |
| --- | --- | --- |
| `MONGODB_URI` | `mongodb://localhost:27017` | 連線 URI |
| `MONGODB_DATABASE` | `fae` | 資料庫名稱 |
| `MONGODB_COLLECTION` | `users` | 集合名稱 |

#### 自訂 HTTP 資料來源

一般讀取可用 [`@faehq/http`](docs/http.md)。如果要自訂傳輸方式，可依下列範例實作 Data Provider。

```typescript
import { createUserEntityService, type UserDataProvider } from '@faehq/core';

const httpProvider: UserDataProvider = {
  async fetchRawUser(id, signal) {
    const res = await fetch(`/api/users/${encodeURIComponent(id)}`, { signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json(); // must match UserEntityRaw
  },
};

const users = createUserEntityService({ provider: httpProvider });
```

一般的前後端資料流程如下。

```text
Browser → DIY HTTP Data Provider → your API → Database Adapter → MySQL / MongoDB
```

### 核心概念

#### Entity（應用程式使用的資料模型）

內建 User 範例使用 camelCase 欄位名稱。

```typescript
interface UserEntity {
  id: string;
  name: string;
  email: string;
}
```

#### Raw Entity（資料庫或 API 的原始格式）

內建 User 範例使用 snake_case 欄位名稱。

```typescript
interface UserEntityRaw {
  id: string;
  user_name: string;
  email_address: string;
}
```

核心以 `toUserEntity()` 將原始資料轉成 User。自訂模型可用 `from()` 設定欄位映射，或自行提供 `toEntity`。

#### AsyncState\<T\>

所有前端配接器共用以下非同步狀態。

```typescript
type AsyncStatus = 'idle' | 'loading' | 'success' | 'error';

interface AsyncState<T> {
  status: AsyncStatus;
  data: T | null;
  error: CoreDataError | null;
}
```

#### UserRepository（資料庫配接器）

這個介面負責讀取清單、查詢單筆資料、寫入、刪除與關閉連線。

```typescript
interface UserRepository {
  findById(id: string): Promise<UserEntityRaw | null>;
  findAll(): Promise<UserEntityRaw[]>;
  create(data: UserEntityRaw): Promise<UserEntityRaw>;
  update(id: string, data: Partial<Pick<UserEntityRaw, 'user_name' | 'email_address'>>): Promise<UserEntityRaw | null>;
  delete(id: string): Promise<boolean>;
  disconnect(): Promise<void>;
}
```

## 專案結構

```
fullstack-agnostic-data-ecosystem/
├── CONTEXT.md
├── docs/adr/
├── contracts/
├── dotnet/
├── examples/
├── python/
├── packages/
│   ├── verify/               # @faehq/verify
│   ├── core/                 # @faehq/core
│   ├── entity/               # @faehq/entity
│   ├── order/                # @faehq/order
│   ├── http/                 # @faehq/http
│   ├── adapter-mysql/        # @faehq/adapter-mysql
│   ├── adapter-mongodb/      # @faehq/adapter-mongodb
│   ├── adapter-postgres/     # @faehq/adapter-postgres
│   ├── adapter-sqlite/       # @faehq/adapter-sqlite
│   ├── svelte/               # @faehq/svelte
│   ├── react/                # @faehq/react
│   ├── vue/                  # @faehq/vue
│   └── angular/              # @faehq/angular
├── .env.example
├── package.json
├── README.md
└── README.zh-TW.md
```

## 開發路線圖

[遷移驗證路線圖](docs/verification-roadmap.md)列出七項工作與驗收條件。

- [x] 從既有測試擷取行為基準草稿
- [x] 成對比較兩個實作
- [x] 縮小失敗的重播
- [x] 自動找出欄位依賴
- [x] 發布可攜的行為規格草案
- [x] 重現真實開源專案的遷移
- [x] 建立相容性資料集

### 第一個可發布的里程碑（參考 SDK）

- [x] `@faehq/core` 的 Entity Service、型別、轉換、User 範例與模擬資料來源
- [x] `@faehq/react`、`@faehq/vue`、`@faehq/angular` 行為一致
- [x] `@faehq/adapter-mysql`
- [x] `@faehq/adapter-mongodb`
- [x] README 與領域模型文件（`CONTEXT.md` 和 ADR）對齊

### 後續項目

- [x] 為 UserEntityRaw 匯出可跨語言使用的 JSON Schema 原型
- [x] 支援自訂模型的契約與 CI 基準比對
- [x] 使用相同情境驗證 SDK 與獨立的原生 JavaScript HTTP 用戶端
- [x] HTTP 配接器、Node SQLite API 與[五組實際驗收情境](docs/http.md)
- [x] [本機發布候選套件與效能門檻](docs/toolchain.md)
- [ ] 其他語言的後端執行環境配接器（暫緩）

## 開發與測試

```bash
npm run build
npm run typecheck
npm test
```

本專案使用 **Vitest**。測試檔放在 `packages/<pkg>/src/**/*.test.ts`，從根目錄執行 `npm test`。依照 [AGENTS.md](AGENTS.md) 的規範，優先透過 Entity Service 或 UserRepository 驗證外部行為。

推送至 `main` 或對它提出 PR 時，CI 會執行型別檢查、建置、契約檢查與測試。共用案例涵蓋 React、Vue、Svelte、Angular 19，並在 Angular 17.3.12 重跑。要單獨執行框架案例，請使用 `npm test -- useFaeEntity use-fae-entity packages/svelte`。

## 參與貢獻

歡迎貢獻。大型變更前請先閱讀 [CONTEXT.md](CONTEXT.md) 與[架構決策紀錄](docs/adr/)，並開立 Issue 討論設計。

## 授權

本專案採用 [MIT 授權](./LICENSE)，允許個人與商業使用、修改及散布。提供軟體副本或其實質部分時，請保留著作權聲明與授權聲明。
