import { spawnSync } from 'node:child_process';
import { observe } from '../../dist/black/consumer.js';

export function invoke(variant, args) {
  const result = spawnSync('docker', ['run', '--rm', '--network', 'none', '-w',
    '/pilot/' + variant, process.env.FAE_PILOT_IMAGE || 'fae-black-pilot', 'python', '-m', 'black',
    '--config', 'tests/data/empty_pyproject.toml', ...args], { encoding: 'utf8', timeout: 10000 });
  if (![0, 1].includes(result.status) || result.stderr) throw new Error('Black invocation failed');
  return observe(result);
}

export const perform = (_, args) => invoke('24.10.0/clean', args);
