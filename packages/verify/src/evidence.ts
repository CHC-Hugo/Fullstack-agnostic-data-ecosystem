// Node 22 supports rawJSON. Standard JSON.stringify would erase the sign of -0.
export function evidenceJSON(value: unknown) {
  const json = JSON as JSON & { rawJSON(text: string): unknown };
  return JSON.stringify(value, (_, item) => {
    if (typeof item === 'number' && !Number.isFinite(item)) throw new Error('Expected finite numbers');
    return Object.is(item, -0) ? json.rawJSON('-0') : item;
  }, 2);
}
