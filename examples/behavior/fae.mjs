import { createEntityService, createEntityController } from '@faehq/core';

let finish;
const selection = createEntityController(createEntityService({
  provider: {
    fetchRaw(id) {
      return new Promise(resolve => {
        finish = () => resolve({ id, email_address: id.toLowerCase() + '@example.com' });
      });
    },
  },
  toEntity: raw => ({ id: raw.id, email: raw.email_address }),
}));

export async function perform(action, input) {
  if (action === 'select') selection.select(input);
  else if (action === 'clear') selection.select(null);
  else if (action === 'settle') {
    if (selection.getSnapshot().status !== 'loading') throw new Error('Select an id before settling');
    await new Promise(resolve => {
      const off = selection.subscribe(state => {
        if (state.status !== 'loading') { off(); resolve(); }
      });
      finish();
    });
  } else throw new Error('Unknown action ' + action);
  return selection.getSnapshot();
}
export const dispose = selection.dispose;
