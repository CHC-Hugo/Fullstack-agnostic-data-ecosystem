import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { setTimeout as wait } from 'node:timers/promises';
import { chromium } from 'playwright-core';
import { verifySvelte } from './svelte/verify.mjs';

async function verify(browser, name, args) {
  const probe = createServer();
  probe.listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const port = probe.address().port;
  await new Promise(resolve => probe.close(resolve));
  const url = 'http://127.0.0.1:' + port;
  const child = spawn(process.execPath, args, {
    windowsHide: true, stdio: 'inherit',
    env: { ...process.env, HOST: '127.0.0.1', PORT: String(port), NEXT_TELEMETRY_DISABLED: '1' },
  });
  const page = await browser.newPage();
  const errors = [];
  await page.route('**/favicon.ico', route => route.fulfill({ status: 204 }));
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', m => {
    if (m.type() === 'error' || /hydration|mismatch/i.test(m.text())) errors.push(m.location().url + ' ' + m.text());
  });
  try {
    let response;
    for (let i = 0; i < 100 && child.exitCode === null; i++) {
      try { response = await fetch(url, { signal: AbortSignal.timeout(5000) }); break; }
      catch { await wait(150); }
    }
    assert.equal(response?.status, 200, name + ' SSR unavailable');
    assert.match(await response.text(), /<output[^>]*>Alice Chen<\/output>/);
    await page.goto(url);
    await page.locator('main[data-ready="true"]').waitFor({ timeout: 10000 });
    const output = page.locator('output');
    assert.equal(await output.textContent(), 'Alice Chen');
    for (const [button, value] of [['Next','Bob Lin'],['Missing','error'],['Reset','Alice Chen']]) {
      await page.getByRole('button', { name: button }).click();
      await page.waitForFunction(text => document.querySelector('output')?.textContent === text,
        value, { timeout: 5000 });
    }
    assert.deepEqual(errors, []);
    console.log('PASS', name, 'SSR, hydration, switch, error, reset');
  } finally {
    await page.close();
    child.kill();
  }
}

const browser = await chromium.launch({ channel: process.env.FAE_BROWSER || 'chrome' });
try {
  await verifySvelte(browser);
  await verify(browser, 'Next.js', ['node_modules/next/dist/bin/next', 'start', 'next', '-H', '127.0.0.1']);
  await verify(browser, 'Nuxt', ['nuxt/.output/server/index.mjs']);
} finally {
  await browser.close();
}
