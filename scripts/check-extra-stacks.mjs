import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { capture, verify } from '@faehq/verify';
import { connect } from '../examples/node-api/client.mjs';
import { checkProvider } from './check-http-provider.mjs';
import { createHttpProvider } from '@faehq/http';
import { createOrderEntityService } from '@faehq/order';

const children = [];

async function start(command, args, options = {}) {
  const child = spawn(command, args, { windowsHide: true, stdio: ['pipe', 'pipe', 'inherit'], ...options });
  children.push(child);
  const lines = createInterface({ input: child.stdout });
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error(command + ' startup timed out')), 60000);
    child.on('error', error => { clearTimeout(timeout); reject(error); });
    child.once('exit', code => { clearTimeout(timeout); reject(new Error(command + ' exited ' + code)); });
    lines.on('line', line => {
      const match = /^FAE_PORT=(\d+)$/.exec(line);
      if (match) {
        clearTimeout(timeout);
        resolve('http://127.0.0.1:' + match[1]);
      } else console.log(line);
    });
  });
}

async function stop(child) {
  if (!child.pid || child.exitCode !== null || child.signalCode) return;
  const exit = once(child, 'exit');
  const timeout = setTimeout(() => child.kill('SIGKILL'), 10000);
  try {
    child.stdin.end();
    const [code] = await exit;
    assert.equal(code, 0, 'Fixture failed to shut down cleanly');
  } finally {
    clearTimeout(timeout);
  }
}

async function checkCrud(origin) {
  const spec = JSON.parse(await readFile('contracts/behavior/user-crud.json', 'utf8'));
  const trace = await capture(spec, connect(origin));
  assert.deepEqual(verify(spec, trace).diagnostics, []);
  const adapter = connect(origin);
  const send = async (method, path, body) => adapter.perform('request', { method, path, body });
  const order = { id: 'x', items: [{ sku: '茶', cents: 150 }] };
  assert.equal((await send('POST', '/orders', order)).status, 201);
  assert.equal((await send('PATCH', '/orders/x', { items: [{ sku: '茶', cents: 'wrong' }] })).status, 422);
  assert.equal((await send('PATCH', '/orders/x', { shipped: true })).status, 200);
  const orders = createOrderEntityService(createHttpProvider({ collection: origin + '/orders' }));
  assert.deepEqual(await orders.fetch('x'), { ...order, shipped: true, totalCents: 150 });
  assert.equal((await send('DELETE', '/orders/x')).status, 204);
  await assert.rejects(orders.fetch('x'), { code: 'ORDER_NOT_FOUND' });
  console.log('PASS EF Core User CRUD via shared Node client and validated Order updates');
}

async function checkBlazor(origin) {
  const spec = JSON.parse(await readFile('contracts/behavior/switch-user.json', 'utf8'));
  const { chromium } = createRequire(new URL('../examples/web/package.json', import.meta.url))('playwright-core');
  const browser = await chromium.launch({ channel: process.env.FAE_BROWSER || 'chrome' });
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(12000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(origin);
    await page.locator('main[data-ready="true"]').waitFor();
    // Record rendered snapshots. The backend can finish before click() returns.
    await page.evaluate(() => {
      const output = document.querySelector('output');
      window.states = [];
      const changes = new MutationObserver(() => {
        const state = { status: output.dataset.status, data: output.dataset.id
          ? { id: output.dataset.id, email: output.textContent } : null };
        window.states.push(state);
      });
      changes.observe(output, { subtree: true, childList: true, attributes: true, characterData: true });
    });
    const trace = [];
    for (const { action, input } of spec.steps) {
      if (action !== 'settle') {
        const name = action === 'clear' ? 'Clear' : input;
        await page.getByRole('button', { name, exact: true }).click();
      }
      await page.waitForFunction(() => window.states.length > 0);
      trace.push({ action, state: await page.evaluate(() => window.states.shift()) });
    }
    assert.deepEqual(verify(spec, trace).diagnostics, []);
    await page.getByRole('button', { name: 'Missing' }).click();
    await page.locator('output[data-status="error"]').waitFor();
    assert.equal(await page.locator('output').textContent(), 'USER_NOT_FOUND');
    assert.deepEqual(errors, []);
    console.log('PASS Blazor server UI + Spring Boot API, switch-user observations and missing user');
  } finally {
    await browser.close();
  }
}

try {
  const spring = process.env.FAE_SPRING_URL ?? await start('java', ['-jar', 'examples/spring/target/fae-spring.jar']);
  const result = await checkProvider(spring);
  console.log('PASS Spring Boot', result.scenario, result.steps, 'steps');
  if (!process.argv.includes('--spring-only')) {
    const cwd = resolve('examples/blazor/bin/publish');
    const exe = process.env.FAE_BLAZOR_EXE;
    const ui = await start(exe || 'dotnet', exe ? [] : ['Fae.Blazor.dll'], {
      cwd, env: { ...process.env, FAE_SPRING_URL: spring },
    });
    await checkBlazor(ui);
    await checkCrud(ui);
  }
} finally {
  await Promise.all(children.map(stop));
}
