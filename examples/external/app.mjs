// A plain JS application. The API changed from email to email_address.
export function createClient(load) {
  let pending;
  let state = { status: 'idle', data: null };
  return {
    select(id) {
      pending = load(id);
      state = { status: 'loading', data: null };
    },
    async settle() {
      state = { status: 'success', data: await pending };
    },
    clear() {
      pending = undefined;
      state = { status: 'idle', data: null };
    },
    snapshot() { return state; },
  };
}
