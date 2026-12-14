import type ts from 'typescript';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { writeFile } from 'node:fs/promises';
import { z } from 'zod';
import { jsonPath } from './diagnostics.js';
import { consumers } from './manifest.js';

const targets = z.array(z.strictObject({
  file: z.string().min(1), export: z.string().min(1), name: z.string().min(1),
  scenarios: z.array(z.string().min(1)).default([]),
})).min(1).max(500);

type Location = { name: string; file: string; line: number; column: number };

function compiler(): typeof ts {
  try {
    return createRequire(resolve('package.json'))('typescript');
  } catch {
    throw new Error('Install TypeScript in the project and run discover from its root');
  }
}

export async function discover(input: unknown, config: string, out: string, manual: unknown) {
  const t = compiler();
  const entries = targets.parse(input).map(item => ({ ...item, file: resolve(dirname(config), item.file) }));
  const program = t.createProgram([...new Set(entries.map(e => e.file))], {
    strict: true, noEmit: true, skipLibCheck: true, target: t.ScriptTarget.ES2022,
    module: t.ModuleKind.NodeNext, jsx: t.JsxEmit.Preserve, types: [],
  });
  const checker = program.getTypeChecker();
  const reads: (Location & { path: string })[] = [];
  const unresolved: (Location & { reason: string })[] = [];
  const manifest = consumers.parse(manual);
  for (const entry of entries) {
    const { file, name } = entry;
    const source = program.getSourceFile(file);
    const module = source && checker.getSymbolAtLocation(source);
    if (!source || !module) throw new Error('Expected a TypeScript module at ' + file);
    const locate = (node: ts.Node): Location => {
      const pos = source.getLineAndCharacterOfPosition(node.getStart(source));
      return { name, file, line: pos.line + 1, column: pos.character + 1 };
    };
    const unknown = (node: ts.Node, reason: string) => { unresolved.push({ ...locate(node), reason }); };
    const symbol = checker.getExportsOfModule(module).find(s => s.name === entry.export);
    const declaration = symbol?.valueDeclaration;
    const fn = declaration && t.isVariableDeclaration(declaration) ? declaration.initializer : declaration;
    if (!fn || !(t.isFunctionDeclaration(fn) || t.isArrowFunction(fn) || t.isFunctionExpression(fn)) ||
        !fn.body || !fn.parameters[0]) {
      unknown(source, 'expected a local exported function with a typed first parameter');
      continue;
    }
    const issue = program.getSyntacticDiagnostics(source)[0] ?? program.getSemanticDiagnostics(source)[0];
    if (issue) {
      const pos = source.getLineAndCharacterOfPosition(issue.start ?? 0);
      unresolved.push({ name, file, line: pos.line + 1, column: pos.character + 1, reason: 'TS' + issue.code });
      continue;
    }
    const uses = new Map<ts.Symbol, ts.Identifier[]>();
    function collect(node: ts.Node) {
      if (t.isIdentifier(node)) {
        const sym = t.isShorthandPropertyAssignment(node.parent)
          ? checker.getShorthandAssignmentValueSymbol(node.parent) : checker.getSymbolAtLocation(node);
        if (sym) {
          if (!uses.has(sym)) uses.set(sym, []);
          uses.get(sym)!.push(node);
        }
      }
      t.forEachChild(node, collect);
    }
    collect(fn.body);
    const paths = new Set<string>();
    const read = (node: ts.Node, path: string) => {
      if (path === '$') return unknown(node, 'whole input escaped');
      paths.add(path);
      reads.push({ ...locate(node), path });
    };
    const append = (path: string, key: string) => path + jsonPath([key]).slice(1);
    function bind(binding: ts.BindingName, path: string) {
      if (t.isIdentifier(binding)) {
        const sym = checker.getSymbolAtLocation(binding);
        const refs = sym && uses.get(sym)?.filter(id => id !== binding);
        if (!refs?.length) return read(binding, path);
        for (const ref of refs) follow(ref, path);
        return;
      }
      for (const item of binding.elements) {
        if (t.isOmittedExpression(item)) continue;
        const key = item.propertyName ?? item.name;
        if (item.dotDotDotToken || item.initializer) unknown(item, 'rest or default binding');
        else if (t.isArrayBindingPattern(binding)) bind(item.name, path + '[]');
        else if (t.isIdentifier(key) || t.isStringLiteral(key)) bind(item.name, append(path, key.text));
        else unknown(item, 'computed binding');
      }
    }
    function follow(node: ts.Expression, path: string): void {
      const parent = node.parent;
      if ((t.isBinaryExpression(parent) && parent.left === node &&
          parent.operatorToken.kind >= t.SyntaxKind.FirstAssignment &&
          parent.operatorToken.kind <= t.SyntaxKind.LastAssignment) ||
          t.isDeleteExpression(parent) || t.isPostfixUnaryExpression(parent) ||
          (t.isPrefixUnaryExpression(parent) && [t.SyntaxKind.PlusPlusToken, t.SyntaxKind.MinusMinusToken].includes(parent.operator))) {
        return unknown(node, 'write access');
      }
      const type = checker.getNonNullableType(checker.getTypeAtLocation(node));
      if (type.flags & (t.TypeFlags.Any | t.TypeFlags.Unknown)) return unknown(node, 'untyped input');
      if (t.isParenthesizedExpression(parent) || t.isNonNullExpression(parent)) return follow(parent, path);
      if (t.isVariableDeclaration(parent) && parent.initializer === node) {
        if (!(parent.parent.flags & t.NodeFlags.Const)) return unknown(node, 'mutable alias');
        return bind(parent.name, path);
      }
      if (t.isElementAccessExpression(parent) && parent.expression === node) {
        const key = parent.argumentExpression;
        if (t.isStringLiteral(key)) return follow(parent, append(path, key.text));
        if (checker.isArrayType(type) && checker.getTypeAtLocation(key).flags & t.TypeFlags.NumberLike)
          return follow(parent, path + '[]');
        return unknown(key, 'dynamic key');
      }
      if (t.isPropertyAccessExpression(parent) && parent.expression === node) {
        const key = parent.name.text;
        if (checker.isArrayType(type)) {
          if (key === 'length') return read(parent, path);
          const call = parent.parent;
          const cb = t.isCallExpression(call) && call.arguments[0];
          if (cb && (t.isArrowFunction(cb) || t.isFunctionExpression(cb)) &&
              ['reduce', 'map', 'forEach', 'some', 'every'].includes(key)) {
            if (key === 'reduce' && call.arguments.length < 2) return unknown(parent, 'implicit accumulator');
            if (cb.parameters.length > (key === 'reduce' ? 3 : 2)) return unknown(cb, 'array callback escape');
            const item = cb.parameters[key === 'reduce' ? 1 : 0];
            if (item) return bind(item.name, path + '[]');
          }
          return unknown(parent, 'unsupported array operation');
        }
        if (type.flags & t.TypeFlags.Object) return follow(parent, append(path, key));
      }
      read(node, path);
    }
    bind(fn.parameters[0].name, '$');
    const prior = manifest.find(c => c.name === name);
    if (prior) {
      prior.paths = [...new Set([...prior.paths, ...paths])];
      prior.scenarios = [...new Set([...prior.scenarios, ...entry.scenarios])];
    } else if (paths.size) manifest.push({ name, paths: [...paths], scenarios: entry.scenarios });
    if (!paths.size && !unresolved.some(u => u.name === name)) unknown(fn, 'no field reads');
  }
  if (unresolved.length) return { status: 'review', reads, unresolved };
  await writeFile(out, JSON.stringify(consumers.parse(manifest), null, 2) + '\n', { flag: 'wx' });
  return { status: 'suggested', reads, unresolved, file: out };
}
