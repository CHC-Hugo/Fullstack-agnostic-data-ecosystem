import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { readFileSync, existsSync } from 'node:fs';
import { base, pages } from './navigation.mjs';

const server = createServer((req, res) => {
  const pathname = new URL(req.url, 'http://localhost').pathname;
  if (!pathname.startsWith(base)) return res.writeHead(404).end();
  const name = '.vitepress/dist/' + pathname.slice(base.length) + (pathname.endsWith('/') ? 'index.html' : '');
  const types = { js:'text/javascript', css:'text/css', json:'application/json', html:'text/html', woff2:'font/woff2' };
  if (!existsSync(name)) return res.writeHead(404).end();
  res.setHeader('Content-Type', types[name.split('.').pop()] || 'application/octet-stream');
  res.end(readFileSync(name));
});
server.listen(0, '127.0.0.1');
await once(server, 'listening');
const root = 'http://127.0.0.1:' + server.address().port + base;
let browser;
try {
  browser = await chromium.launch({ channel: process.env.FAE_BROWSER || 'chrome' });
  const page = await browser.newPage({ colorScheme: 'light' });
  const failures = [];
  page.on('pageerror', e => failures.push(e.message));
  page.on('response', r => { if (r.status() >= 400) failures.push(r.url()); });
  page.setDefaultTimeout(10000);
  for (const locale of ['', 'zh-TW/']) {
    for (const [slug] of pages) {
      const path = locale + (slug === 'index' ? '' : slug + '.html');
      assert((await page.goto(root + path)).ok(), path);
      await page.locator('main h1').first().waitFor();
      if (slug === 'spec') {
        const pending = page.waitForEvent('download');
        await page.locator('main a[download="fae_behavior.py"]').click();
        const artifact = await pending;
        assert.equal(artifact.suggestedFilename(), 'fae_behavior.py');
        assert.deepEqual(readFileSync(await artifact.path()), readFileSync('.vitepress/dist/fae_behavior.py'));
      }
      const count = {architecture:3, agents:1, migration:1, frontend:1}[slug];
      if (count) await page.locator('main svg[id^="mermaid"]').nth(count-1).waitFor();
      const links = await page.locator('main a[href]').evaluateAll(elements => elements.map(a => a.href));
      for (const url of links) {
        if (!url.startsWith(root)) continue;
        const file = new URL(url).pathname.slice(base.length);
        assert(existsSync('.vitepress/dist/' + file + (!file || file.endsWith('/') ? 'index.html' : '')), url);
      }
    }
  }
  await page.goto(root + 'migration.html');
  await page.locator('.VPNavBarTranslations').hover();
  await page.locator('.VPNavBarTranslations a').getByText('繁體中文').click();
  await page.waitForURL(root + 'zh-TW/migration.html');
  await page.locator('.VPNavBarSearch button').first().click();
  await page.locator('#localsearch-input').fill('FAE202');
  await page.locator('.results a').first().waitFor();
  await page.keyboard.press('Escape');
  await page.locator('.VPNavBarAppearance button').click();
  await page.locator('html.dark').waitFor();
  await page.setViewportSize({width:390,height:844});
  await page.locator('.VPLocalNav .menu').click();
  await page.locator('.VPSidebar a[href$="/zh-TW/entities.html"]').click();
  await page.waitForURL(root + 'zh-TW/entities.html');
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.deepEqual(failures, []);
  console.log('PASS Chrome routes, diagrams, language switch, search, dark mode and mobile navigation');
} finally {
  await browser?.close();
  server.close();
}
