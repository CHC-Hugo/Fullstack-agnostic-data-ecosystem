// Release tracks (ADR 19). @faehq/verify is versioned on its own. The reference
// SDK packages, PyPI fae-contracts and NuGet FAE.Contracts share one version.
//
//   node scripts/release-tracks.mjs              print both versions
//   node scripts/release-tracks.mjs verify-v0.2.0  check a release tag, print its track
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const root = new URL('../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8');
const semver = /^\d+\.\d+\.\d+$/;

export const tracks = {
  verify: { tag: 'verify-v', packages: ['verify'] },
  sdk: { tag: 'v', packages: readdirSync(new URL('packages/', root)).filter(dir => dir !== 'verify').sort() },
};

const packageVersion = dir => JSON.parse(read('packages/' + dir + '/package.json')).version;

/** Return each track's version. Throw if a track is internally inconsistent. */
export function trackVersions() {
  const verify = packageVersion('verify');
  assert.match(verify, semver, '@faehq/verify version');
  assert.ok(read('CHANGELOG.md').includes('## @faehq/verify ' + verify),
    'CHANGELOG.md needs a "## @faehq/verify ' + verify + '" section');
  const sdk = packageVersion('core');
  assert.match(sdk, semver, '@faehq/core version');
  for (const dir of tracks.sdk.packages) assert.equal(packageVersion(dir), sdk, 'packages/' + dir + ' must match @faehq/core');
  assert.ok(read('pyproject.toml').includes('version = "' + sdk + '"'), 'pyproject.toml must match @faehq/core');
  assert.ok(read('dotnet/Fae.Contracts.csproj').includes('<Version>' + sdk + '</Version>'), 'Fae.Contracts.csproj must match @faehq/core');
  return { verify, sdk };
}

/** Map a release tag to its track, or throw if it names no current version. */
export function trackForTag(tag) {
  const versions = trackVersions();
  for (const [name, { tag: prefix }] of Object.entries(tracks).sort((a, b) => b[1].tag.length - a[1].tag.length)) {
    if (tag.startsWith(prefix)) {
      assert.equal(tag.slice(prefix.length), versions[name], tag + ' does not match the ' + name + ' version');
      return name;
    }
  }
  throw new Error('Unknown release tag ' + tag + '. Use verify-vX.Y.Z or vX.Y.Z.');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [tag] = process.argv.slice(2);
  console.log(tag ? trackForTag(tag) : JSON.stringify(trackVersions()));
}
