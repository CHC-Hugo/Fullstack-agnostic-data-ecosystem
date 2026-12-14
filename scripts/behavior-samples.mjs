export function samples(seed, count) {
  let state = seed;
  function pick(list) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return list[Math.floor(state / 2 ** 32 * list.length)];
  }
  const keys = ['x', '0', '訂單', 'a.b', 'quote"', 'space key', '[]', 'nested', 'x/y', '😀'];
  function value(depth = 3) {
    const leaf = pick([null, true, false, 0, 1, -1, 0.125, 5e-324, 1e100, '', 'a', '茶']);
    if (!depth) return leaf;
    switch (pick([0, 1, 2, 3])) {
      case 0: return { [pick(keys)]: value(depth - 1) };
      case 1: return [value(depth - 1), value(depth - 1)];
      default: return leaf;
    }
  }
  return Array.from({ length: count }, (_, index) => {
    const steps = Array.from({ length: pick([1, 2, 3]) }, (_, i) =>
      ({ action: 'read' + i, expect: { [pick(keys)]: value() } }));
    const spec = { version: 1, scenario: 'seed-' + seed + '-' + index, steps };
    const reference = steps.map(({ action, expect }) => ({ action, state: structuredClone(expect) }));
    const trace = structuredClone(reference);
    const target = pick(trace);
    const key = Object.keys(target.state)[0];
    switch (pick(['keep', 'drop', 'replace', 'expand', 'action', 'short', 'long', 'invalid'])) {
      case 'drop': delete target.state[key]; break;
      case 'replace': target.state[key] = value(); break;
      case 'expand': target.state.more = value(); break;
      case 'action': target.action = 'other'; break;
      case 'short': trace.pop(); break;
      case 'long': trace.push({ action: 'more', state: {} }); break;
      case 'invalid': delete target.state; break;
    }
    return { spec, reference, trace, exact: pick([true, false]) };
  });
}

export const seed = Number(process.env.FAE_SEED ?? 20261214);
if (!Number.isSafeInteger(seed) || seed < 0 || seed > 0xffffffff) throw new Error('Expected a uint32 FAE_SEED');
