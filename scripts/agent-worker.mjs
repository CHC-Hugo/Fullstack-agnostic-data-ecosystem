import { createInterface } from 'node:readline';
import { compareSchemas } from '@faehq/verify/schema';
import { verifyChange } from '@faehq/verify/plan';
import { parseSpec } from '@faehq/verify/spec';
import { proposeRepair } from '@faehq/verify/repair';
import { describeError, render } from '@faehq/verify/diagnostics';

function handle(request) {
  if (request.action === 'draft') {
    const steps = request.trace.map(({ action, input, state }) => ({ action, input, expect: state }));
    return { status: 'review', draft: parseSpec({ version: 1, scenario: request.scenario, steps }) };
  }
  if (request.action === 'change') return verifyChange(request);
  if (request.action === 'compare') {
    const result = compareSchemas(request.baseline, request.candidate);
    return { ...result, details: result.diagnostics.map(render).join('\n').slice(0, 4096) };
  }
  if (request.action === 'verify') {
    const { before, after, mapping } = proposeRepair(request.spec, request.trace);
    return {
      status: before.passed ? 'passed' : after.passed ? 'repairable' : 'failed',
      diagnostics: before.diagnostics, mapping, verifiedAfterMapping: after.passed,
    };
  }
  throw new Error('Unknown operation');
}

for await (const line of createInterface({ input: process.stdin })) {
  let output;
  try {
    const request = JSON.parse(line, (key, value) => {
      if (key === '__proto__') throw new Error('Unsupported field __proto__');
      return value;
    });
    output = JSON.stringify(handle(request));
    if (Buffer.byteLength(output) > 1024 * 1024) throw new Error('Report too large. Split the scenario.');
  } catch (error) {
    const d = describeError(error, { help: 'Check the submitted schema or trace and retry.' });
    output = JSON.stringify({ status: 'review', diagnostics: [d], details: render(d) });
  }
  process.stdout.write(output + '\n');
}
