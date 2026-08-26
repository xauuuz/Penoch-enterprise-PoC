# Milling v3 vs v4 ΓÇö Head-to-Head (16 tools, post-hoc VB threshold ΓëÑ0.50mm)

| tool | maxVB | true-wear | v3 adverse@r | v4 adverse@r | v3 wearIdx | v4 wearIdx | v3 mats/dec/crit | v4 mats/dec/crit |
|---|---|---|---|---|---|---|---|---|
| 1 | 0.50 | YES | 16 | 8 | 6 | 74 | 0/0/0 | 2/2/2 |
| 2 | 0.55 | YES | - | 10 | 0 | 44 | 0/0/0 | 1/1/0 |
| 3 | 0.55 | YES | - | 10 | 0 | 43 | 0/0/0 | 1/1/0 |
| 4 | 0.49 | no | - | 6 | 0 | 12 | 0/0/0 | 0/0/0 |
| 5 | 0.74 | YES | - | 5 | 0 | 26 | 0/0/0 | 1/1/0 |
| 6 | 0.00 | no | - | - | 0 | 0 | 0/0/0 | 0/0/0 |
| 7 | 0.46 | no | 5 | 5 | 12 | 31 | 0/0/0 | 1/1/0 |
| 8 | 0.62 | YES | - | 6 | 0 | 13 | 0/0/0 | 0/0/0 |
| 9 | 0.81 | YES | - | 5 | 0 | 59 | 0/0/0 | 1/1/0 |
| 10 | 0.70 | YES | 10 | 5 | 22 | 100 | 0/0/0 | 3/3/2 |
| 11 | 0.76 | YES | 23 | 5 | 6 | 100 | 0/0/0 | 3/3/2 |
| 12 | 0.65 | YES | - | 7 | 0 | 54 | 0/0/0 | 1/1/0 |
| 13 | 1.53 | YES | 6 | 6 | 34 | 100 | 1/1/0 | 3/3/2 |
| 14 | 1.14 | YES | - | 6 | 0 | 71 | 0/0/0 | 2/2/2 |
| 15 | 0.70 | YES | - | 5 | 0 | 46 | 0/0/0 | 1/1/0 |
| 16 | 0.62 | YES | - | 5 | 0 | 25 | 0/0/0 | 1/1/0 |

## Summary (post-hoc VB ΓëÑ0.50mm)
| metric | v3 | v4 |
|---|---|---|
| TRUE POSITIVES | 4 | 13 |
| FALSE POSITIVES | 1 | 2 |
| FALSE NEGATIVES | 9 | 0 |
| LATE (leadΓëñ0) | 2 | 1 |
| material-change coverage | 1 | 13 |
| decision coverage | 1 | 13 |
| CRITICAL flags | 0 | 10 |
| candidate events total | 14 | 125 |
| v3 FN recovered by v4 | 2,3,5,8,9,12,14,15,16 |
| NEW FN (v3 had TP, v4 lost) | - |
| v4 FN tools | - |
| median lead (TP) | 1 | 4 |
