# 前端框架

```mermaid
stateDiagram-v2
  [*] --> idle
  idle --> loading: select A
  loading --> success: resolve
  loading --> error: reject
  success --> loading: select B
  error --> loading: retry
  loading --> idle: clear
  success --> idle: clear
```

服務每次訂閱讀取一次。ID 改變時要替換訂閱，清除選取時也要清空舊資料。較晚抵達的舊請求結果不得覆蓋新選取。

| Framework | Package | API |
| --- | --- | --- |
| React / Next.js | @faehq/react | FaeProvider · useFaeEntity |
| Vue / Nuxt | @faehq/vue | createFaePlugin · useFaeEntity |
| Angular | @faehq/angular | provideFae · useFaeEntity |
| Svelte | @faehq/svelte | provideUserService · entityStore |

```ts
import { createUserEntityService } from '@faehq/core';
import { entityStore } from '@faehq/svelte';
import { writable } from 'svelte/store';

const id = writable<string | null>('A');
const state = entityStore(createUserEntityService(), id);
const stop = state.subscribe(snapshot => console.log(snapshot.status));
id.set(null);
stop();
```

伺服器端渲染時每個請求各用一份服務。可用 withSharedRequests 合併同一授權範圍內尚未完成的讀取，完成後不保留快取。完成根目錄建置並安裝 Chrome 後執行瀏覽器範例。

```bash
npm ci --prefix examples/web --ignore-scripts
npm run build --prefix examples/web
npm run verify --prefix examples/web
```
