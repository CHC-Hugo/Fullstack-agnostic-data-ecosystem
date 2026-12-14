import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { createRequire } from 'node:module';
import { z } from 'zod';
import { describeError, sourceDocument } from './diagnostics.js';
import { parseSpec } from './spec.js';
import { verifyFile } from './stream.js';

const name = z.string().min(1);
const manifest = z.array(z.strictObject({
  id: name, spec: name, trace: name, baseline: name.optional(),
})).min(1);

async function digest(file: string | URL) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}

async function fingerprint() {
  const require = createRequire(import.meta.url);
  const code = await Promise.all(['engine', 'spec', 'diagnostics', 'stream', 'suite']
    .map(module => digest(new URL('./' + module + '.js', import.meta.url))));
  return [process.version, require('zod/package.json').version, require('jsonc-parser/package.json').version, ...code];
}

async function hit(marker: string, key: string) {
  try {
    return await readFile(marker, 'utf8') === key;
  } catch (cause) {
    if ((cause as NodeJS.ErrnoException).code !== 'ENOENT') throw cause;
    return false;
  }
}

export async function verifySuite(input: unknown, file: string, cacheDir?: string) {
  const cases = manifest.parse(input);
  if (new Set(cases.map(item => item.id)).size !== cases.length) throw new Error('Duplicate case id');
  const reader = cacheDir ? await fingerprint() : undefined;
  const checks = [];
  for (const item of cases) {
    const { id } = item;
    const spec = resolve(dirname(file), item.spec);
    const trace = resolve(dirname(file), item.trace);
    const baseline = item.baseline && resolve(dirname(file), item.baseline);
    const files = baseline ? [spec, trace, baseline] : [spec, trace];
    const keyForInputs = async () => createHash('sha256').update(JSON.stringify([
      reader, id, ...await Promise.all(files.map(digest)),
    ])).digest('hex');
    try {
      const key = cacheDir && await keyForInputs();
      const marker = cacheDir && key && join(cacheDir, key + '.pass');
      if (marker && key && await hit(marker, key)) {
        checks.push({ id, status: 'passed', reused: true });
        continue;
      }
      const parsed = await readFile(spec, 'utf8').then(text => {
        const doc = sourceDocument(text, spec);
        return parseSpec(doc.data, doc);
      });
      const result = await verifyFile(parsed, trace, baseline, 64, { offset: 0, limit: 20 });
      if (cacheDir && marker && key && result.passed) {
        if (key !== await keyForInputs()) throw new Error('Inputs changed during verification');
        await mkdir(cacheDir, { recursive: true, mode: 0o700 });
        try {
          await writeFile(marker, key, { flag: 'wx', mode: 0o600 });
        } catch (cause) {
          if ((cause as NodeJS.ErrnoException).code !== 'EEXIST') throw cause;
        }
      }
      checks.push({ id, status: result.passed ? 'passed' : 'failed', reused: false, ...result });
    } catch (cause) {
      checks.push({ id, status: 'review', reused: false, diagnostics: [describeError(cause)] });
    }
  }
  const status = checks.some(c => c.status === 'review') ? 'review'
    : checks.some(c => c.status === 'failed') ? 'failed' : 'passed';
  return { status, checks };
}
