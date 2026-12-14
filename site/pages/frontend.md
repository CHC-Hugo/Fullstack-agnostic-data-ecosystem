# Frontend frameworks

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

A service subscription performs one read. Replace it when the selected ID changes. Clearing a selection must clear old data and late results must not replace the new selection.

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

Use a new service per SSR request. Optional withSharedRequests coalesces pending reads within an authorization context. It does not cache finished results. Run browser fixtures with Chrome installed after the root build.

```bash
npm ci --prefix examples/web --ignore-scripts
npm run build --prefix examples/web
npm run verify --prefix examples/web
```
