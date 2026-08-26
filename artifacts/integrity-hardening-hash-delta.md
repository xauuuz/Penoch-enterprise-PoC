# Integrity hardening — core hash delta

Prior baseline: `artifacts/penoch-v0.1.0-core-hashes.txt`
New baseline: `artifacts/penoch-core-hashes-post-integrity.txt`

Unchanged core files: 34
Changed core files: 4

## Intentionally modified (expected)

- `src\penoch\changes\detectMaterialChanges.ts`
  - old: `0f9f2cca84ec12d117898fe7ffc89239c6d702fdc7a2b1eb8cd4ef2e5c9da1ab`
  - new: `7a1c7043ba1e19e009e4e6ce5c5f03959a765e93eae9a8466baf604c5f654cd2`

- `src\penoch\core\engine.ts`
  - old: `a9c4841253ff4ab7398db8ce2261854d2bc71ed9f1b08ce345f20b9d346c9d45`
  - new: `0dd765a7a9ebf8de5f20e6fa3d76ef3ed61a0c1f2985be403d4b849259841330`

- `src\penoch\direction\compatibility.ts`
  - old: `eefea402005f7c18e92bbac4697991d6e3f636f52e0fc078cfdb92e703daedd7`
  - new: `be180eb5d7e2466292643bdc019b0369f7e9c5345f92ead916b712cdf2584b67`

- `src\penoch\direction\computeDirection.ts`
  - old: `231d472e45ddbf2edb4c5ad9e9189ad1f68d079d0c526768e23e4baa58159718`
  - new: `506fa3f1aeb69f3ae00b7feb5b441769e894defccdb369a54791681ed82f6352`

