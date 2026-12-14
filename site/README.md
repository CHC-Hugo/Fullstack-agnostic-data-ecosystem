# FAE documentation

Run from the repository root using Node.js 22.13+ and Chrome.

```sh
npm ci
npm run build
npm ci --prefix site --ignore-scripts
npm run build --prefix site
npm run check --prefix site
npm run browser --prefix site
```

Use `npm run dev --prefix site` for local edits. Add a page under
`site/pages/` and its translation under `site/pages/zh-TW/`. Register
both in navigation.mjs. Keep example blocks identical. Use ts for
typechecked snippets, sh for the repository CLI walkthrough, bash for
environment-specific recipes, and mermaid for diagrams.

The generator reads compiled workspace declarations through the TypeScript
compiler API. Rebuild the workspaces after changing exports. Edit errors.mjs
to maintain code descriptions. Generated pages and machine-readable files
are ignored. Keep the project base and public URLs in sync when renaming.

Pull requests build and test the site. Only main can deploy the static
output to GitHub Pages using the Documentation workflow. To redeploy a
fix, rerun that workflow from main. Check both language entry points and
the JSON downloads after deployment.
