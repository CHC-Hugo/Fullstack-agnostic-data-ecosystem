---
status: accepted
---

# Publish npm packages under @faehq and read FAE as Framework-Agnostic Equivalence

The npm scope `@fae` belongs to another publisher, so none of the thirteen
`@fae/*` workspace packages could be published. `@faejs` was also taken.
The packages move to the `@faehq` scope, an organization created for this
project. FAE now stands for Framework-Agnostic Equivalence, which describes
the verification product from [ADR 17](0017-migration-verification-first.md);
the former expansion, Fullstack-Agnostic Data Ecosystem, described the SDK.

Keeping the FAE letters avoids renaming the `fae` and `fae-verify` commands,
the `FAE101`-style diagnostic codes, PyPI `fae-contracts`, NuGet
`FAE.Contracts` and the repository. Nothing had been published under the old
names, so no compatibility aliases are needed. ADRs 1–17 keep the names they
were written with.
