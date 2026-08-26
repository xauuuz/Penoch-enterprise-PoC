# C-MAPSS DATA_TEST Inventory (Milestone 2, Phase 1)

Source location: `D:\Orsyn_POC\DATA_TEST` (= `D:\ORSYN_POC\DATA_TEST`, same
directory under case-insensitive Windows paths). Nothing was moved, renamed,
or deleted.

## Files found

| File | Bytes | Lines | Role |
|---|---|---|---|
| `readme.txt` | 2,442 | 34 | Official dataset description |
| `Damage Propagation Modeling.pdf` | 434,158 | — | Saxena et al., PHM08 reference paper |
| `train_FD001.txt` | 3,515,356 | 20,631 | Run-to-failure trajectories (train) |
| `train_FD002.txt` | 9,082,480 | 53,759 | „ |
| `train_FD003.txt` | 4,213,862 | 24,720 | „ |
| `train_FD004.txt` | 10,350,705 | 61,249 | „ |
| `test_FD001.txt` | 2,228,855 | 13,096 | Truncated trajectories (test) |
| `test_FD002.txt` | 5,734,587 | 33,991 | „ |
| `test_FD003.txt` | 2,826,651 | 16,596 | „ |
| `test_FD004.txt` | 6,957,759 | 41,214 | „ |
| `RUL_FD001.txt` | 429 | 100 | True remaining cycles per test engine (POST-HOC ONLY) |
| `RUL_FD002.txt` | 1,110 | 259 | „ |
| `RUL_FD003.txt` | 428 | 100 | „ |
| `RUL_FD004.txt` | 1,084 | 248 | „ |

## Subset identification (from supplied `readme.txt`, not assumed)

| Subset | Train trajs | Test trajs | Operating conditions | Fault modes |
|---|---|---|---|---|
| FD001 | 100 | 100 | **ONE (Sea Level)** | **ONE (HPC degradation)** |
| FD002 | 260 | 259 | SIX | ONE (HPC degradation) |
| FD003 | 100 | 100 | ONE (Sea Level) | TWO (HPC + Fan) |
| FD004 | 248 | 249 | SIX | TWO (HPC + Fan) |

## Format verification (sampled)

- Headerless, whitespace-separated numeric rows; trailing spaces present.
- Sampled column counts: `train_FD001`=26, `train_FD003`=26, `test_FD004`=26.
- Columns per supplied readme: 1 unit · 2 cycle · 3–5 operational settings ·
  6–26 sensor measurements s1…s21.
- No malformed rows detected at sample level; full-parse validation happens in
  the deterministic parser (see `src/adapters/manufacturing/parse.ts`).

## Unexpected / unrelated files

None. The PDF and readme are legitimate dataset companions.

## Subset selected for the first experiment: **FD001**

Why (verified, not assumed):
1. The supplied `readme.txt` states FD001 has exactly **ONE operating
   condition** — this eliminates condition-induced false deterioration, which
   is the main confounder Milestone 2 must reason about honestly.
2. Exactly **ONE fault mode** — a single coherent deterioration story.
3. Smallest train file (20,631 rows) → fastest deterministic iteration.
4. FD002/FD004's six conditions would require condition-normalization logic
   whose leakage-safety is harder to argue in a first pass; FD003 adds a second
   fault mode. Both remain available for later phases if FD001 succeeds.

RUL/test files for FD001 are reserved exclusively for Phase 15 post-hoc
evaluation; the adapter never reads them.
