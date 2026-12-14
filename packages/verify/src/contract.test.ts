import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { compareSchemas, parseSchema } from './schema.js';
import { plan, verifyChange } from './plan.js';

const root = new URL('../../../', import.meta.url);
const order = JSON.parse(readFileSync(new URL('contracts/order.v1.json', root), 'utf8'));

/** Return a copy of the Order v1 contract changed by `edit`. */
function changed(edit: (schema: any) => void) {
  const copy = structuredClone(order);
  edit(copy);
  return copy;
}

const codes = (report: { diagnostics: { code: string; path?: string }[] }) =>
  report.diagnostics.map(d => [d.code, d.path]);

describe('contract comparison', () => {
  it('accepts an unchanged contract', () => {
    expect(compareSchemas(order, order)).toEqual({ status: 'compatible', diagnostics: [] });
  });

  it('accepts a new optional field on an open object', () => {
    const after = changed(s => { s.properties.note = { type: 'string' }; });
    expect(compareSchemas(order, after).status).toBe('compatible');
  });

  it('ignores the order of string enum values', () => {
    const before = changed(s => { s.properties.state = { type: 'string', enum: ['open', 'paid'] }; });
    const after = changed(s => { s.properties.state = { type: 'string', enum: ['paid', 'open'] }; });
    expect(compareSchemas(before, after).status).toBe('compatible');
  });

  it('reports a changed field type at the nested field path', () => {
    const after = changed(s => { s.properties.items.items.properties.cents.type = 'string'; });
    const report = compareSchemas(order, after);
    expect(report.status).toBe('breaking');
    expect(report.diagnostics).toEqual([expect.objectContaining({
      code: 'FAE101', path: '$.items[].cents', expected: 'number', actual: 'string',
    })]);
  });

  it('reports removed fields, presence changes and incompatible additions', () => {
    const after = changed(s => {
      delete s.properties.shipped;
      s.required = ['id'];
      s.properties.currency = { type: 'string' };
      s.required.push('currency');
    });
    expect(codes(compareSchemas(order, after))).toEqual([
      ['FAE104', '$.items'],
      ['FAE103', '$.shipped'],
      ['FAE105', '$.currency'],
    ]);
  });

  it('rejects any new field on a closed object', () => {
    const before = changed(s => { s.additionalProperties = false; });
    const after = changed(s => { s.additionalProperties = false; s.properties.note = { type: 'string' }; });
    expect(codes(compareSchemas(before, after))).toEqual([['FAE105', '$.note']]);
  });

  it('reports changed constraints and union alternatives', () => {
    const before = changed(s => {
      s.properties.id = { type: 'string', maxLength: 36 };
      s.properties.ref = { anyOf: [{ type: 'string' }, { type: 'null' }] };
    });
    const after = changed(s => {
      s.properties.id = { type: 'string', maxLength: 64 };
      s.properties.ref = { anyOf: [{ type: 'integer' }, { type: 'null' }] };
    });
    expect(codes(compareSchemas(before, after))).toEqual([['FAE102', '$.id'], ['FAE106', '$.ref']]);
  });

  it('treats a local $defs reference like the inline definition', () => {
    const referenced = changed(s => {
      s.$defs = { Line: s.properties.items.items };
      s.properties.items.items = { $ref: '#/$defs/Line' };
    });
    expect(compareSchemas(order, referenced).status).toBe('compatible');
  });

  it.each([
    ['an unsupported keyword', { type: 'object', properties: {}, if: {} }],
    ['an external reference', { $ref: 'https://example.com/order.json' }],
    ['a cyclic reference', { $defs: { A: { $ref: '#/$defs/A' } }, $ref: '#/$defs/A' }],
    ['the reserved key __proto__', JSON.parse('{"type":"object","properties":{"__proto__":{"type":"string"}}}')],
    ['an empty enum', { type: 'string', enum: [] }],
    ['an impossible numeric range', { type: 'integer', minimum: 2, maximum: 1 }],
  ])('requires review for %s', (_, schema) => {
    expect(() => parseSchema(schema)).toThrow(expect.objectContaining({ code: 'FAE100' }));
  });

  it('stops expanding a schema nested deeper than the review limit', () => {
    let deep: object = { type: 'string' };
    for (let i = 0; i < 200; i++) deep = { type: 'array', items: deep };
    expect(() => parseSchema(deep)).toThrow(expect.objectContaining({
      code: 'FAE100', message: 'Schema expansion limit exceeded',
    }));
  });
});

describe('migration plan', () => {
  const consumers = [
    { name: 'Order summary', paths: ['$.items[].cents'], scenarios: ['order-total'] },
    { name: 'Shipment badge', paths: ['$.shipped'], scenarios: ['provider-parity'] },
  ];

  it('selects only the consumers and replays a breaking change affects', () => {
    const after = changed(s => { s.properties.items.items.properties.cents.type = 'string'; });
    const report = plan(order, after, consumers);
    expect(report.status).toBe('breaking');
    expect(report.impact).toEqual([
      { name: 'Order summary', paths: ['$.items[].cents'], scenarios: ['order-total'] },
    ]);
    expect(report.replay).toEqual(['order-total']);
    expect(report.coverage).toBe('declared consumers only');
    expect(report.rollback).toMatch(/Keep the old reader/);
  });

  it('matches a consumer that declares a parent path', () => {
    const after = changed(s => { s.properties.items.items.properties.cents.type = 'string'; });
    const report = plan(order, after, [{ name: 'Cart', paths: ['$.items'], scenarios: ['cart'] }]);
    expect(report.replay).toEqual(['cart']);
  });

  it('describes additive fields and their storage without calling them breaking', () => {
    const after = changed(s => {
      s.properties.tags = { type: 'array', items: { type: 'string' }, 'x-fae-relation': 'many' };
    });
    const report = plan(order, after);
    expect(report.status).toBe('compatible');
    expect(report.coverage).toBe('unknown');
    expect(report.changes).toEqual([expect.objectContaining({
      path: '$.tags', operation: 'add', risk: 'additive', required: false,
      storage: 'ID list or indexed join table',
    })]);
  });

  it('asks for a backfill before enforcing a new required field', () => {
    const after = changed(s => { s.properties.currency = { type: 'string' }; s.required.push('currency'); });
    const [change] = plan(order, after).changes;
    expect(change).toMatchObject({ path: '$.currency', risk: 'breaking', required: true });
    expect(change.instruction).toMatch(/backfill/);
  });

  it('reports no changes and no rollback for an identical contract', () => {
    const report = plan(order, order, consumers);
    expect(report).toMatchObject({ status: 'compatible', changes: [], impact: [], replay: [], rollback: null });
  });
});

describe('change verification', () => {
  const after = changed(s => { s.properties.note = { type: 'string' }; });
  const consumers = [{ name: 'Notes', paths: ['$.note'], scenarios: ['notes'] }];
  const spec = { version: 1, scenario: 'notes', steps: [{ action: 'load', expect: { note: 'hi' } }] };

  it('passes when every selected replay is supplied and passes', () => {
    const report = verifyChange({ baseline: order, candidate: after, consumers,
      observations: [{ spec, trace: [{ action: 'load', state: { note: 'hi' } }] }] });
    expect(report).toMatchObject({ status: 'passed', missing: [], uncovered: [] });
  });

  it('fails when a supplied replay fails', () => {
    const report = verifyChange({ baseline: order, candidate: after, consumers,
      observations: [{ spec, trace: [{ action: 'load', state: { note: 'bye' } }] }] });
    expect(report.status).toBe('failed');
  });

  it('asks for review when a selected replay is missing', () => {
    const report = verifyChange({ baseline: order, candidate: after, consumers });
    expect(report).toMatchObject({ status: 'review', missing: ['notes'] });
  });

  it('asks for review when no declared consumer covers a change', () => {
    const report = verifyChange({ baseline: order, candidate: after,
      observations: [{ spec, trace: [{ action: 'load', state: { note: 'hi' } }] }] });
    expect(report).toMatchObject({ status: 'review', uncovered: ['$.note'] });
  });

  it('reports a breaking contract before looking at replays', () => {
    const broken = changed(s => { delete s.properties.shipped; });
    const report = verifyChange({ baseline: order, candidate: broken, consumers,
      observations: [{ spec, trace: [{ action: 'load', state: { note: 'hi' } }] }] });
    expect(report.status).toBe('breaking');
  });
});
