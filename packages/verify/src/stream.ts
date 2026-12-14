import { createReadStream } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { visit } from 'jsonc-parser';
import { sourceDocument, type Diagnostic, type Keys } from './diagnostics.js';
import { evaluate } from './engine.js';
import { parseSpec, type Spec } from './spec.js';

// Avoid retaining a source tree for successful rows. Fall back to the canonical
// reader for detailed errors and build the location index only on demand.
function compactSource(text: string, file: string) {
  const scopes: Set<string>[] = [];
  let invalid = false;
  visit(text, {
    onObjectBegin() { scopes.push(new Set()); },
    onObjectEnd() { scopes.pop(); },
    onObjectProperty(key) {
      const names = scopes.at(-1);
      if (!names || key === '__proto__' || names.has(key)) invalid = true;
      else names.add(key);
    },
    onLiteralValue(value) { if (typeof value === 'number' && !Number.isFinite(value)) invalid = true; },
    onError() { invalid = true; },
  }, { disallowComments: true });
  if (invalid) return sourceDocument(text, file);
  let source: ReturnType<typeof sourceDocument> | undefined;
  return { data: JSON.parse(text), file, location(keys: Keys) {
    source ??= sourceDocument(text, file);
    return source.location(keys);
  } };
}

export async function readScenario(file: string) {
  const doc = compactSource(new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(await readFile(file)), file);
  return parseSpec(doc.data, doc);
}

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
    const doc = compactSource(text, file);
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

async function* batches(file: string, size: number) {
  let batch: ReturnType<typeof observation>[] = [];
  for await (const row of observations(file)) {
    batch.push(row);
    if (batch.length === size) {
      yield batch;
      batch = [];
    }
  }
  if (batch.length) yield batch;
}

export async function verifyFile(spec: Spec, file: string, baseline?: string, size = 64,
  page?: { offset: number; limit: number }) {
  if (!Number.isSafeInteger(size) || size < 1) throw new Error('Expected a positive batch size');
  if (page && (!Number.isSafeInteger(page.limit) || page.limit < 1 ||
      !Number.isSafeInteger(page.offset) || page.offset < 0)) {
    throw new Error('Expected a positive --limit and a nonnegative --offset');
  }
  let total = 0;
  function retain() {
    const index = total++;
    return !page || (index >= page.offset && index - page.offset < page.limit);
  }
  const diagnostics: Diagnostic[] = [];
  let offset = 0;
  const reference = baseline === undefined ? undefined : batches(baseline, size);
  try {
    for await (const rows of batches(file, size)) {
      const part = { ...spec, steps: spec.steps.slice(offset, offset + rows.length) };
      const expected = reference ? (await reference.next()).value?.map(row => row.data) ?? [] : undefined;
      if (expected && !evaluate(part, expected, undefined, false, undefined, offset, () => false).passed) {
        throw new Error('Baseline fails its own specification');
      }
      const source = { location(keys: Keys) { return rows[Number(keys[0]) - offset].location(keys); } };
      const report = evaluate(part, rows.map(row => row.data), source, !!reference, expected, offset, retain);
      for (const issue of report.diagnostics) diagnostics.push(issue);
      offset += rows.length;
    }
    if (reference && !(await reference.next()).done) throw new Error('Baseline has extra observations');
  } finally {
    await reference?.return(undefined);
  }
  if (offset < spec.steps.length) throw Object.assign(new Error('Incomplete trace'), {
    code: 'FAE001', path: '$[' + offset + ']', help: 'Record one observation for each action before comparing behavior.',
  });
  return { scenario: spec.scenario, passed: total === 0, steps: spec.steps.length, diagnostics,
    ...(page && { page: { ...page, total, hasMore: total - page.offset > page.limit } }) };
}
