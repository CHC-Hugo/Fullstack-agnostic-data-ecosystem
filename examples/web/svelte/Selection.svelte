<script>
  import { writable } from 'svelte/store';
  import { userStore } from '@faehq/svelte';

  const id = writable(null);
  const state = userStore(id);
</script>

<button onclick={() => id.set('1')}>Load</button>
<button onclick={() => id.set('2')}>Next</button>
<button onclick={() => id.set('missing')}>Missing</button>
<button onclick={() => id.set(null)}>Clear</button>
<output>{$state.data?.name ?? $state.status}</output>
