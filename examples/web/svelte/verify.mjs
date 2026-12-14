import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { compile } from 'svelte/compiler';
import { build } from 'esbuild';

export async function verifySvelte(browser) {
  const source = await readFile(new URL('Selection.svelte', import.meta.url), 'utf8');
  const { js } = compile(source, { generate: 'client', name: 'Selection' });
  const bundle = await build({
    stdin: {
      contents: js.code + '\nimport {mount} from "svelte"; mount(Selection,{target:document.body});',
      resolveDir: fileURLToPath(new URL('../../../packages/svelte/', import.meta.url)),
    },
    bundle: true, write: false, minify: true, conditions: ['browser'],
  });
  const page = await browser.newPage();
  page.setDefaultTimeout(5000);
  try {
    await page.setContent('<!doctype html><body></body>');
    await page.addScriptTag({ content: bundle.outputFiles[0].text });
    for (const [button, text] of [['Load','Alice Chen'], ['Next','Bob Lin'], ['Missing','error'], ['Clear','idle']]) {
      await page.getByRole('button', { name: button }).click();
      await page.waitForFunction(value => document.querySelector('output')?.textContent === value, text);
    }
    console.log('PASS Svelte 5 load, switch, error, clear');
  } finally {
    await page.close();
  }
}
