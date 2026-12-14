import { perform as reference } from './reference.mjs';

export function perform(action, input) {
  const state = reference(action, input);
  // Intentional regression for the migration guide.
  return action === 'read' ? { totalCents: state.totalCents / 100 } : state;
}
