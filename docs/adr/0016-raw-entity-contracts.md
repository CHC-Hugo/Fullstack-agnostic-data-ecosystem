# Export Raw Entity input contracts and protect rolling upgrades

User validates its three required strings using a small built-in definition.
Custom services can supply a compatible parser such as Zod 4.6. Keep the
parser and schema conversion behind structural interfaces so consumers that
only read Users do not bundle Zod. Existing typed providers remain usable.
Generate JSON Schema from the input definition, before mapping to an Entity.
Keep Node file operations in build scripts and the repository CLI.

During deployment old and new clients and providers may coexist. Compare
candidate schemas with reviewed snapshots in both directions for required fields
and types. Allow new optional fields on open objects. Flag removals conservatively
and require review for unsupported keywords. This check covers declared shapes
only. Runtime validation still matters when an API returns unexpected data.
