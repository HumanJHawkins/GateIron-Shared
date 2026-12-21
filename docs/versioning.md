# Versioning

Semver; the published version is the contract. Changing a token's value is a minor. Removing
a token, renaming a class, or changing what a function returns is a major;
before 1.0 it is a minor marked **Breaking** in the changelog.
`CHANGELOG.md` carries the release notes. A release: bump `version` and the changelog on `main`,
tag it `v<version>` and push the tag, then in GateIron.com `node scripts/packages.js publish ../GateIron-Shared`,
commit the file it packs into `packages/dist` and deploy GateIron.com. Its status list shows each site still
behind; `status --prune` removes files no site uses.
