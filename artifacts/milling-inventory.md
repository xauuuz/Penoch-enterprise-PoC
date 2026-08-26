# NASA Milling Dataset — DATA_TEST2 Inventory (Milestone 3, Phase 1)

## Provenance of the supplied files
`DATA_TEST2` initially contained a byte-identical copy of `DATA_TEST`
(C-MAPSS). Per explicit approval, that copy was removed and the official NASA
Milling Tool-Wear dataset was obtained and extracted here:

| File | Bytes | SHA-256 (first 16 hex) | Identity |
|---|---|---|---|
| `mill.mat` | 72,575,144 | recorded below | MATLAB 5.0 MAT-file, Platform PCWIN, Created Tue Nov 27 15:59:45 2007 |
| `Readme.pdf` | 179,630 | recorded below | Experiment description document |

Header verification (`mill.mat`, first 128 bytes): descriptor string begins
"MATLAB 5.0 MAT-file"; endian indicator `IM` (little-endian) — matches the
MAT-5 specification the adapter implements.

Full hashes are recorded in `artifacts/milling-source-hashes.txt`.

## What the archive contained
The zip expanded to exactly these two files (no directory nesting, no extras).

## Format implications
`mill.mat` is a MATLAB Level-5 binary file whose payloads are zlib-compressed
(`miCOMPRESSED`) elements. The milestone therefore ships a dependency-free,
deterministic MAT-5 reader (`src/adapters/milling/matfile.ts`, node:zlib only)
rather than converting the source offline — DATA_TEST2 stays immutable and all
derivation happens in code.

## Documentation
`Readme.pdf` describes the experiment (machining conditions, channels, flank
wear VB measurement practice). Text was extracted deterministically with
`tools/pdf-text.ts`; findings are consolidated in
`artifacts/milling-profile.md`.
