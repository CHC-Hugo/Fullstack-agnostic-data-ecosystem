import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, rmSync, readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import ts from 'typescript';
import { pages } from './navigation.mjs';
import { errors } from './errors.mjs';
import '../benchmarks/matrix/check.mjs';

const read = path => readFileSync(path, 'utf8').replaceAll('\r\n', '\n');
const blocks = path => [...read(path).matchAll(/^```(\w+)\n([\s\S]*?)\n```/gm)];
const scratch = mkdtempSync(join(tmpdir(), 'fae-guide-'));
const snippets = mkdtempSync('./.snippets-');
const commands = [];
const sources = [];
try {
  for (const [slug] of pages) {
    const en = blocks('pages/' + slug + '.md');
    const tw = blocks('pages/zh-TW/' + slug + '.md');
    assert.deepEqual(en.map(m => m[0]), tw.map(m => m[0]), slug);
    for (const [, lang, code] of en) {
      if (lang === 'ts' && slug !== 'api') {
        const file = join(snippets, slug + sources.length + '.mts');
        writeFileSync(file, code);
        sources.push(file);
      }
      if (lang === 'json') JSON.parse(code);
      if (lang === 'sh') commands.push(...code.split('\n'));
    }
  }
  const program = ts.createProgram(sources, {
    module: ts.ModuleKind.NodeNext, target: ts.ScriptTarget.ES2022,
    strict: true, noEmit: true, skipLibCheck: true,
  });
  const diagnostics = ts.getPreEmitDiagnostics(program);
  assert.equal(diagnostics.length, 0, diagnostics.map(d => ts.flattenDiagnosticMessageText(d.messageText, '\n')).join('\n'));

  function run(args, expected = 0) {
    const result = spawnSync(process.execPath, args, { cwd: '..', encoding: 'utf8', timeout: 45000 });
    assert.equal(result.status, expected, args.join(' ') + '\n' + result.stdout + result.stderr);
    return result.stdout;
  }
  for (const command of commands) {
    if (['npm ci', 'npm run build'].includes(command)) continue;
    if (command === 'npm run verify:http') { run(['scripts/check-http.mjs']); continue; }
    const args = command.split(' ');
    const executable = args.shift();
    if (executable === 'npm' && command.startsWith('npm run contract:export -- ')) {
      args.splice(0, 3, 'scripts/export-schema.mjs');
    } else assert.equal(executable, 'node');
    for (const [i, arg] of args.entries()) {
      if (['draft.json', 'reviewed.json', 'dist/breaking.json', 'reduced.json', 'suggested.json'].includes(arg)) {
        args[i] = join(scratch, arg.split('/').pop());
      }
    }
    if (args.includes('compare')) {
      const draft = JSON.parse(read(join(scratch, 'draft.json')));
      assert.equal(draft.status, 'draft');
      assert.deepEqual(draft.spec.steps.map(s => s.expect.data?.id ?? null), [null, 'A', null, 'B', null]);
      writeFileSync(join(scratch, 'reviewed.json'), JSON.stringify({ ...draft, status: 'reviewed' }));
    }
    const output = run(args, command.includes('stale.json') || args.includes('migrate') ? 1 : 0);
    if (args.includes('compare')) assert.equal(JSON.parse(output).status, 'passed');
    if (args.includes('minimize')) {
      const report = JSON.parse(output);
      assert.deepEqual(report.keptSteps, [2, 4]);
      const replay = JSON.parse(run(['packages/verify/fae.mjs', ...report.replay.slice(1)], 1));
      assert.equal(replay.candidate.diagnostics[0].path, '$[1].state.totalCents');
    }
    if (args.includes('discover')) assert.deepEqual(JSON.parse(read(join(scratch, 'suggested.json'))),
      JSON.parse(read('../examples/consumers.json')));
    if (args.includes('migrate')) assert.deepEqual(JSON.parse(output).replay, ['order-total']);
  }
  const files = ['../packages', '../scripts'].flatMap(root =>
    readdirSync(root, {recursive:true}).filter(file =>
      /^(?:[^\\/]+[\\/]src[\\/].+\.ts|[^\\/]+\.mjs)$/.test(file)).map(file => join(root, file)));
  const codes = new Set(files.flatMap(path => read(path).match(/FAE\d{3}/g) ?? []));
  assert.deepEqual([...codes].sort(), Object.keys(errors).sort());
  console.log('PASS', pages.length, 'page pairs,', sources.length, 'TS examples, CLI fixtures and', codes.size, 'codes');
} finally {
  rmSync(scratch, { recursive: true, force: true });
  rmSync(snippets, { recursive: true, force: true });
}
