import { parseTree, findNodeAtLocation, printParseErrorCode } from 'jsonc-parser';

import type { Node, ParseError } from 'jsonc-parser';

export type Keys = (string | number)[];
export type Source = ReturnType<typeof sourceDocument>;
export interface Diagnostic {
  code: string;
  message: string;
  path?: string;
  expected?: string;
  actual?: string;
  help?: string;
  file?: string;
  line?: number;
  column?: number;
  first?: { line: number; column: number };
  reason?: string;
  suggestion?: { kind: string };
  anchor?: string;
  step?: number;
  action?: string;
}

export function jsonPath(keys: Keys) {
  return '$' + keys.map(k => typeof k === 'number' ? '[' + k + ']'
    : /^[a-zA-Z_$][\w$]*$/.test(k) ? '.' + k : '[' + JSON.stringify(k) + ']').join('');
}

export function pathKeys(path: string) {
  const keys: Keys = [];
  for (const match of path.matchAll(/\.([\w$]+)|\[(\d+|"(?:\\.|[^"\\])*")\]/g)) {
    keys.push(match[1] ?? JSON.parse(match[2]));
  }
  return keys;
}

export function sourceDocument(text: string, file: string) {
  // Index newlines only if a diagnostic needs coordinates. Lookups may arrive out of order.
  let starts: number[] | undefined;
  function position(offset: number) {
    if (!starts) {
      starts = [0];
      const newline = /\r\n?|\n/g;
      while (newline.exec(text)) starts.push(newline.lastIndex);
    }
    let low = 0, high = starts.length;
    while (low + 1 < high) {
      const mid = Math.floor((low + high) / 2);
      if (starts[mid] <= offset) low = mid;
      else high = mid;
    }
    return { line: low + 1, column: offset - starts[low] + 1 };
  }
  const issues: ParseError[] = [];
  const tree = parseTree(text, issues, { disallowComments: true });
  if (issues.length) {
    const issue = issues[0];
    throw Object.assign(new Error(printParseErrorCode(issue.error)), {
      code: 'FAE001', file, ...position(issue.offset),
      help: 'Correct the JSON syntax here, then rerun verification.',
    });
  }
  function inspect(node: Node, keys: Keys) {
    if (node.type === 'number' && !Number.isFinite(node.value)) {
      throw Object.assign(new Error('Number outside the finite binary64 range'), {
        code: 'FAE001', file, path: jsonPath(keys), ...position(node.offset),
        reason: 'non-finite', suggestion: { kind: 'check-number-range' },
        help: 'Use a finite number or encode an exact identifier as a string.',
      });
    }
    if (node.type === 'object') {
      const seen = new Map<string, number>();
      for (const property of node.children ?? []) {
        const [key, value] = property.children!;
        const offset = seen.get(key.value);
        if (offset !== undefined) {
          throw Object.assign(new Error('Duplicate JSON key'), {
            code: 'FAE001', file, path: jsonPath([...keys, key.value]),
            reason: 'duplicate-key', suggestion: { kind: 'disambiguate-keys' },
            ...position(key.offset), first: position(offset),
            help: 'Remove the duplicate key or assign distinct names before verification.',
          });
        }
        seen.set(key.value, key.offset);
        inspect(value, [...keys, key.value]);
      }
    } else if (node.type === 'array') {
      node.children?.forEach((item, i) => inspect(item, [...keys, i]));
    }
  }
  if (tree) inspect(tree, []);
  const data = JSON.parse(text, (key, value) => {
    if (key === '__proto__') throw new Error('Unsupported JSON key __proto__');
    return value;
  });
  return {
    data, file,
    location(keys: Keys) {
      const parts = [...keys];
      let node = findNodeAtLocation(tree!, parts);
      while (!node && parts.length) {
        parts.pop();
        node = findNodeAtLocation(tree!, parts);
      }
      if (!node) return { file };
      const anchor = node.parent?.type === 'property' ? node.parent.children![0] : node;
      return { file, ...position(anchor.offset), anchor: jsonPath(parts) };
    },
  };
}

export function describeError(cause: unknown, fallback: Partial<Diagnostic> = {}): Diagnostic {
  const error = (cause ?? {}) as Partial<Diagnostic>;
  const { code, message, path, expected, actual, help, file, line, column, anchor } = error;
  const details = { path, expected, actual, help, file, line, column, anchor, first: error.first,
    reason: error.reason, suggestion: error.suggestion };
  return {
    code: code || 'FAE001', message: message || String(cause),
    ...fallback,
    ...Object.fromEntries(Object.entries(details).filter(([, value]) => value !== undefined)),
  };
}

// Render the field path instead of printing response bodies or secrets.
export function render(d: Diagnostic) {
  const location = [d.file, d.line, d.column].filter(Boolean).join(':');
  const result = [`error[${d.code}]: ${d.message}`];
  if (location) result.push('  --> ' + location);
  if (d.first) result.push('   = first occurrence at ' + d.first.line + ':' + d.first.column);
  if (d.step !== undefined) result.push(`   = step ${d.step}: ${d.action}`);
  if (d.path) {
    const start = Math.max(d.path.lastIndexOf('.'), d.path.lastIndexOf('[')) + 1;
    result.push('   |', '   | ' + d.path, '   | ' + ' '.repeat(start) + '^'.repeat(d.path.length - start));
  }
  if (d.anchor && d.anchor !== d.path) result.push('   = source: ' + d.anchor);
  for (const key of ['expected', 'actual', 'help'] as const) {
    if (d[key] !== undefined) result.push('   = ' + key + ': ' + d[key]);
  }
  return result.join('\n');
}
