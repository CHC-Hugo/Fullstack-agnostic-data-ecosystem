---
status: accepted
---

# Rename the repository to framework-agnostic-equivalence

[ADR 18](0018-rename-to-faehq-scope.md) kept the repository name
`Fullstack-agnostic-data-ecosystem`. That name describes the former data SDK,
not the verification product from [ADR 17](0017-migration-verification-first.md),
and searches for migration or equivalence checks do not find it. The
repository is now `CHC-Hugo/framework-agnostic-equivalence`, the expansion of
FAE. It is lowercase with hyphens because GitHub Pages paths use the name.

GitHub redirects the old web, Git and raw file URLs. GitHub Pages does not, so
the documentation moved to <https://chc-hugo.github.io/framework-agnostic-equivalence/>
and the old site path stops working. `@faehq/verify` 0.1.0 and 0.2.0 link to
the old site, so 0.2.1 republishes the package with the new links.

The FAE name, the `@faehq` packages, the `fae` and `fae-verify` commands, the
diagnostic codes, PyPI `fae-contracts` and NuGet `FAE.Contracts` are
unchanged. ADRs 1–19 keep the names they were written with.
