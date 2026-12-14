import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseSchema, type Schema } from './schema.js';

// Use schema text only as quoted data or a checked identifier, never as source code.
const reserved = new Set(('abstract assert boolean break byte case catch char class const continue default do double else enum extends false final finally float for goto if implements import instanceof int interface long native new null package private protected public return short static strictfp super switch synchronized this throw throws transient true try void volatile while _ clone finalize getClass hashCode notify notifyAll toString wait').split(' '));
const primitives = {
  string: ['string', 'str', 'string', 'java.lang.String'],
  number: ['number', 'float', 'double', 'java.lang.Double'],
  integer: ['number', 'int', 'long', 'java.lang.Long'],
  boolean: ['boolean', 'bool', 'bool', 'java.lang.Boolean'],
};

export function generate(schema: unknown, name: string) {
  const root = parseSchema(schema);
  if (root.type !== 'object' || !/^[A-Z][A-Za-z0-9_]{0,63}$/.test(name) ||
      ['BaseModel', 'Field', 'System', 'None', 'True', 'False'].includes(name)) {
    throw new Error('Use an object schema and a PascalCase model name');
  }
  const ts: string[] = [], py: string[] = [], cs: string[] = [], java: string[] = [];
  let count = 0;
  function types(node: Schema): string[] {
    if ('variants' in node) {
      const nonNull = node.variants.filter(v => v.type !== 'null');
      if (nonNull.length !== 1 || node.variants.length !== 2) throw new Error('Only nullable unions can be generated');
      const [t, p, c, j] = types(nonNull[0]);
      return [t + ' | null', p + ' | None', c + '?', j];
    }
    if (node.type === 'array') {
      const [t, p, c, j] = types(node.items);
      return ['Array<' + t + '>', 'list[' + p + ']', c + '[]', 'java.util.List<' + j + '>'];
    }
    if (node.type === 'object') {
      const child = name + 'Part' + ++count;
      record(node, child);
      return [child, child, child, child];
    }
    if (node.type === 'null') throw new Error('Unsupported model type ' + node.type);
    return primitives[node.type];
  }
  function record(node: Extract<Schema, { type: 'object' }>, model: string) {
    const fields = Object.entries(node.properties).map(([key, sub]) => {
      if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key) || reserved.has(key)) throw new Error('Invalid Java record field ' + key);
      const [t, p, c, j] = types(sub);
      const required = node.required.includes(key);
      return {
        ts: '  ' + key + (required ? '' : '?') + ': ' + t + ';',
        py: '    field_' + key + ': ' + p + ' = Field(' + (required ? '' : 'default=None, ') + 'alias=' + JSON.stringify(key) + ')',
        cs: '    [property: System.Text.Json.Serialization.JsonPropertyName(' + JSON.stringify(key) + ')] ' +
          c + (!required && !c.endsWith('?') ? '?' : '') + ' Field_' + key,
        java: j + ' ' + key,
      };
    });
    const lines = (language: keyof typeof fields[number], separator: string) => fields.map(f => f[language]).join(separator);
    ts.push('export interface ' + model + ' {\n' + lines('ts', '\n') + '\n}');
    py.push('class ' + model + '(BaseModel):\n' + (lines('py', '\n') || '    pass'));
    cs.push('public record ' + model + '(\n' + lines('cs', ',\n') + '\n);');
    java.push((model === name ? 'public ' : '') + 'record ' + model + '(' + lines('java', ', ') + ') {}');
  }
  record(root, name);
  return {
    [name + '.ts']: ts.join('\n\n'),
    [name + '.py']: 'from pydantic import BaseModel, Field\n\n' + py.join('\n\n'),
    [name + '.cs']: '#nullable enable\n' + cs.join('\n\n'),
    [name + '.java']: java.join('\n\n'),
    'openapi.json': JSON.stringify({ openapi: '3.1.0', info: { title: name, version: '1.0.0' },
      paths: {}, components: { schemas: { [name]: schema } } }, (key, value) =>
        key === '$ref' && typeof value === 'string' && value.startsWith('#/') ?
          '#/components/schemas/' + name + value.slice(1) : value, 2),
  };
}

export async function writeModels(schema: unknown, name: string, dir: string) {
  const files = generate(schema, name);
  await mkdir(dir);
  for (const [file, text] of Object.entries(files)) {
    await writeFile(join(dir, file), text + '\n', { flag: 'wx' });
  }
  return Object.keys(files);
}
