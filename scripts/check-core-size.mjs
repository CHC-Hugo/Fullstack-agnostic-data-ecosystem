import { build } from 'esbuild';
import { gzipSync } from 'node:zlib';

for (const name of ['createEntityService', 'createUserEntityService']) {
  const result = await build({
    stdin: { contents: `export { ${name} } from '@faehq/core'`, resolveDir: process.cwd() },
    platform: 'browser', format: 'esm', bundle: true, minify: true, write: false, metafile: true,
  });
  const bytes = gzipSync(result.outputFiles[0].contents).length;
  console.log(name, bytes, 'bytes gzipped');
  if (bytes > 4096) {
    console.error('Core entry exceeded the 4 KiB gzip regression budget');
    process.exitCode = 1;
  }
  if (Object.keys(result.metafile.inputs).some(path => path.includes('node_modules/zod/'))) {
    console.error('Unexpected Zod dependency in core');
    process.exitCode = 1;
  }
}
