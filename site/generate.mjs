import { readFileSync, writeFileSync, readdirSync, mkdirSync, copyFileSync } from 'node:fs';
import { resolve, relative } from 'node:path';
import assert from 'node:assert/strict';
import ts from 'typescript';
import { errors } from './errors.mjs';
import { base, pages } from './navigation.mjs';
import { trackVersions } from '../scripts/release-tracks.mjs';

const read = path => readFileSync(path, 'utf8').replaceAll('\r\n', '\n');
const write = (path, value) => writeFileSync('pages/' + path, value);
// The site documents @faehq/verify; the reference SDK has its own version (ADR 19).
const { verify: version, sdk } = trackVersions();
const url = 'https://chc-hugo.github.io' + base;
const modules = [];
for (const dir of readdirSync('../packages').sort()) {
  const pkg = JSON.parse(read('../packages/' + dir + '/package.json'));
  for (const [sub, entry] of Object.entries(pkg.exports)) {
    const file = typeof entry === 'string' ? entry.replace(/\.js$/, '.d.ts') : entry.types;
    if (file.endsWith('.json')) continue;
    modules.push({ name: pkg.name + sub.slice(1), file: resolve('../packages', dir, file) });
  }
}
const program = ts.createProgram(modules.map(m => m.file), {
  module: ts.ModuleKind.NodeNext, target: ts.ScriptTarget.ES2022, skipLibCheck: true, types: [],
});
const checker = program.getTypeChecker();
const api = modules.map(({ name, file }) => {
  const source = program.getSourceFile(file);
  assert(source, 'Run npm run build at the repository root first. Missing ' + file);
  const symbols = checker.getExportsOfModule(checker.getSymbolAtLocation(source));
  const members = symbols.map(symbol => {
    const target = symbol.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol;
    const declarations = target.getDeclarations();
    assert(declarations?.length, name + ' missing declaration for ' + symbol.name);
    const signature = declarations.map(d => d.getText().replaceAll('\r\n', '\n')).join('\n');
    assert(!signature.includes(process.cwd()), 'Local path in generated signature');
    return { name: symbol.name, signature, declaration: relative('..', declarations[0].getSourceFile().fileName).replaceAll('\\', '/') };
  });
  assert(members.length, name);
  return { name, members };
});

mkdirSync('pages/public', { recursive: true });
write('public/api.json', JSON.stringify({ version, sdk, api }, null, 2));
write('public/errors.json', JSON.stringify(Object.entries(errors).map(([code, [en, tw]]) =>
  ({ code, en, 'zh-TW': tw })), null, 2));
copyFileSync('../packages/verify/behavior.schema.json', 'pages/public/behavior.schema.json');
for (const file of ['trace.schema.json', 'behavior-v1.json']) {
  copyFileSync('../contracts/conformance/' + file, 'pages/public/' + file);
}
const notice = read('../LICENSE').trim().split('\n').map(line => '# ' + line).join('\n');
write('public/fae_behavior.py', notice + '\n' + read('../python/fae_behavior.py'));
copyFileSync('../LICENSE', 'pages/public/LICENSE.txt');
for (const name of ['compatibility.json', 'black.json', 'minimal.json', 'reader.json', 'stream.json']) {
  copyFileSync('../benchmarks/results/' + name, 'pages/public/' + name);
}
const index = ['# FAE ' + version, '> Cross-stack contract and behavior verification.'];
const full = [...index];
for (const [lang, prefix] of ['', 'zh-TW/'].entries()) {
  const title = lang ? '繁體中文' : 'English';
  index.push('## ' + title);
  full.push('## ' + title);
  write(prefix + 'errors.md', '# ' + (lang ? '錯誤代碼' : 'Diagnostic codes') + '\n\n' +
    Object.entries(errors).map(([code, messages]) => '## ' + code + '\n\n' + messages[lang]).join('\n\n'));
  write(prefix + 'api.md', '# TypeScript API\n\n' +
    (lang ? '`@faehq/verify` ' + version + '，參考 SDK ' + sdk + '。從公開套件入口產生。包含型別、參數及回傳值。'
      : '`@faehq/verify` ' + version + ', reference SDK ' + sdk + '. Generated from public entry points, including types, parameters and return values.') +
    ' [JSON](/api.json)\n\n' + api.map(m => '## ' + m.name + '\n\n' +
      m.members.map(d => '### ' + d.name + '\n\n```ts\n' + d.signature + '\n```').join('\n\n')).join('\n\n'));
  for (const [slug, en, tw] of pages) {
    const path = prefix + slug + '.md';
    const text = read('pages/' + path);
    const link = url + prefix + (slug === 'index' ? '' : slug + '.html');
    index.push('- [' + (lang ? tw : en) + '](' + link + ')');
    full.push(link, text);
  }
}
write('public/llms.txt', index.join('\n\n') + '\n');
write('public/llms-full.txt', full.join('\n\n') + '\n');
console.log(version, api.length, 'entry points,', api.flatMap(m => m.members).length, 'exports');
