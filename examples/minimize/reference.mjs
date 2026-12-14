let totalCents = 0;
export function perform(action, input) {
  if (action === 'add') {
    totalCents += input;
    return { saved: true };
  }
  if (action === 'read') return { totalCents };
  if (action === 'refresh') return { ready: true };
  throw new Error('Unknown cart action');
}
