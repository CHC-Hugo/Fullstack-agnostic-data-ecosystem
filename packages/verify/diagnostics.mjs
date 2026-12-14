import { parseTree, findNodeAtLocation, printParseErrorCode } from 'jsonc-parser';

export function jsonPath(keys) {
  return '$' + keys.map(k => typeof k === 'number' ? '[' + k + ']'
    : /^[a-zA-Z_$][\w$]*$/.test(k) ? '.' + k : '[' + JSON.stringify(k) + ']').join('');
}

export function pathKeys(path) {
  const keys = [];
  for (const match of path.matchAll(/\.([\w$]+)|\[(\d+|"(?:\\.|[^"\\])*")\]/g)) {
    keys.push(match[1] ?? JSON.parse(match[2]));
  }
  return keys;
}

function position(text, offset) {
  const prefix = text.slice(0, offset);
  const lines = prefix.split(/\r\n|\n|\r/);
  return { line: lines.length, column: lines.at(-1).length + 1 };
}

export function sourceDocument(text, file) {
  const issues = [];
  const tree = parseTree(text, issues, { disallowComments: true });
  if (issues.length) {
    const issue = issues[0];
    throw Object.assign(new Error(printParseErrorCode(issue.error)), {
      code: 'FAE001', file, ...position(text, issue.offset),
      help: 'Correct the JSON syntax here, then rerun verification.',
    });
  }
  const data = JSON.parse(text, (key, value) => {
    if (key === '__proto__') throw new Error('Unsupported JSON key __proto__');
    return value;
  });
  return {
    data, file,
    location(keys) {
      const parts = [...keys];
      let node = findNodeAtLocation(tree, parts);
      while (!node && parts.length) {
        parts.pop();
        node = findNodeAtLocation(tree, parts);
      }
      if (!node) return { file };
      const anchor = node.parent?.type === 'property' ? node.parent.children[0] : node;
      return { file, ...position(text, anchor.offset), anchor: jsonPath(parts) };
    },
  };
}

export function describeError(error, fallback = {}) {
  const { code, message, path, expected, actual, help, file, line, column, anchor } = error;
  return Object.fromEntries(Object.entries({
    code: code || 'FAE001', message: message || String(error), path, expected, actual, help,
    file, line, column, anchor,
  }).filter(([, value]) => value !== undefined).concat(
    Object.entries(fallback).filter(([key]) => error[key] === undefined)
  ));
}

// Render the field path instead of printing response bodies or secrets.
export function render(d) {
  const location = [d.file, d.line, d.column].filter(Boolean).join(':');
  const result = [`error[${d.code}]: ${d.message}`];
  if (location) result.push('  --> ' + location);
  if (d.step !== undefined) result.push(`   = step ${d.step}: ${d.action}`);
  if (d.path) {
    const start = Math.max(d.path.lastIndexOf('.'), d.path.lastIndexOf('[')) + 1;
    result.push('   |', '   | ' + d.path, '   | ' + ' '.repeat(start) + '^'.repeat(d.path.length - start));
  }
  if (d.anchor && d.anchor !== d.path) result.push('   = source: ' + d.anchor);
  for (const key of ['expected', 'actual', 'help']) {
    if (d[key] !== undefined) result.push('   = ' + key + ': ' + d[key]);
  }
  return result.join('\n');
}
