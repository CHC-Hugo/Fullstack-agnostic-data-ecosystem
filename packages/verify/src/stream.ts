import { createReadStream } from 'node:fs';
import { sourceDocument, type Diagnostic, type Keys } from './diagnostics.js';
import { evaluate } from './engine.js';
import type { Spec } from './spec.js';

async function* chunks(file: string) {
  const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
  for await (const bytes of createReadStream(file)) yield decoder.decode(bytes, { stream: true });
  yield decoder.decode();
}

// Frame objects only. The ordinary JSON reader checks each object's full syntax and keys.
async function* observations(file: string) {
  let phase: 'open' | 'first' | 'next' | 'separator' | 'done' = 'open';
  let depth = 0, quoted = false, escaped = false;
  let line = 1, column = 1, cr = false, startLine = 1, startColumn = 1, index = 0;
  let pending = '';
  function invalid(): never {
    throw Object.assign(new Error('Expected a complete JSON array of observations'), {
      file, line, column, code: 'FAE001', path: '$[' + index + ']',
    });
  }
  for await (const chunk of chunks(file)) {
    let from = 0;
    for (let i = 0; i < chunk.length; i++) {
      const c = chunk[i];
      if (depth) {
        if (quoted) {
          if (escaped) escaped = false;
          else if (c === '\\') escaped = true;
          else if (c === '"') quoted = false;
        } else if (c === '"') quoted = true;
        else if (c === '{') depth++;
        else if (c === '}' && --depth === 0) {
          const text = pending + chunk.slice(from, i + 1);
          pending = '';
          yield observation(text, file, index++, startLine, startColumn);
          phase = 'separator';
        }
      } else if (c !== ' ' && c !== '\t' && c !== '\n' && c !== '\r') {
        if (phase === 'open' && c === '[') phase = 'first';
        else if ((phase === 'first' || phase === 'next') && c === '{') {
          from = i;
          startLine = line;
          startColumn = column;
          depth = 1;
        } else if (phase === 'separator' && c === ',') phase = 'next';
        else if ((phase === 'first' || phase === 'separator') && c === ']') phase = 'done';
        else invalid();
      }
      if (c === '\r' || c === '\n') {
        if (!cr || c === '\r') line++;
        column = 1;
      } else column++;
      cr = c === '\r';
    }
    if (depth) pending += chunk.slice(from);
  }
  if (phase !== 'done') invalid();
}

function observation(text: string, file: string, index: number, line: number, column: number) {
  const prefix = '$[' + index + ']';
  const position = (p: { line: number; column: number }) => ({
    line: line + p.line - 1, column: p.column + (p.line === 1 ? column - 1 : 0),
  });
  try {
    const doc = sourceDocument(text, file);
    return { data: doc.data, location(keys: Keys) {
      const loc = doc.location(keys.slice(1));
      if (!('line' in loc) || !loc.line) return { file };
      return { file, ...position({ line: loc.line, column: loc.column! }), anchor: prefix + loc.anchor!.slice(1) };
    } };
  } catch (cause) {
    const error = cause as Diagnostic;
    if (error.first) error.first = position(error.first);
    if (error.line && error.column) Object.assign(error, position({ line: error.line, column: error.column }));
    error.path = prefix + (error.path?.slice(1) ?? '');
    throw cause;
  }
}

export async function verifyFile(spec: Spec, file: string) {
  const diagnostics: Diagnostic[] = [];
  let offset = 0;
  for await (const row of observations(file)) {
    const part = { ...spec, steps: spec.steps.slice(offset, offset + 1) };
    const report = evaluate(part, [row.data], row, false, undefined, offset);
    for (const issue of report.diagnostics) diagnostics.push(issue);
    offset++;
  }
  if (offset < spec.steps.length) throw Object.assign(new Error('Incomplete trace'), {
    code: 'FAE001', path: '$[' + offset + ']', help: 'Record one observation for each action before comparing behavior.',
  });
  return { scenario: spec.scenario, passed: !diagnostics.length, steps: spec.steps.length, diagnostics };
}
