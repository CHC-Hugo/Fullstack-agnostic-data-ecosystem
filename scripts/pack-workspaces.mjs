import { execFileSync } from 'node:child_process';
import { mkdir, readFile, readdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';

const out = resolve(process.argv[2] ?? 'dist/release');
await mkdir(out, { recursive: true });
const version = JSON.parse(await readFile('packages/core/package.json')).version;
assert.match(version, /^\d+\.\d+\.\d+$/);
assert.ok((await readFile('pyproject.toml', 'utf8')).includes('version = "' + version + '"'));
assert.ok((await readFile('dotnet/Fae.Contracts.csproj', 'utf8')).includes('<Version>' + version + '</Version>'));
for (const dir of await readdir('packages')) {
  const cwd = resolve('packages', dir);
  const pkg = JSON.parse(await readFile(resolve(cwd, 'package.json')));
  assert.equal(pkg.version, version, pkg.name);
  const [report] = JSON.parse(execFileSync(process.execPath, [process.env.npm_execpath, 'pack',
    '--json', '--ignore-scripts', '--workspaces=false', '--pack-destination', out], { cwd }));
  const files = new Set(report.files.map(file => file.path));
  for (const entry of [...Object.values(pkg.exports).flatMap(v => typeof v === 'string' ? [v] : Object.values(v)),
    ...Object.values(pkg.bin ?? {})]) {
    assert.ok(files.has(entry.replace(/^\.\//, '')), pkg.name + ' missing ' + entry);
  }
  console.log(report.filename, report.integrity);
}
