# Algae Fourth-Domain Experiment v1 — Results

Process evaluation only. No phase classification accuracy. No TP/FP labels.
Config (frozen experimental): {"windowSamples":5,"relChangeMin":0.08,"densityAbsMin":0.03,"nitrateAbsMin":0.8,"pamAbsMin":0.04,"staleDays":14,"cooldownDays":10,"pamMin":0,"pamMax":1.2,"irradianceDayMeanHigh":250,"checkpointStrideDays":2,"firstCheckpointDay":5,"lastCheckpointDay":260}
Source: artifacts/algae-raw-export.json (raw algae container; not algae_ts/kg).

## Evidence model

| Family | Observation kinds | Signal impact |
|---|---|---|
| Biomass trajectory | biomass_growth / biomass_decline | signal_biomass_standing ± |
| Nutrient resource | nutrient_depletion / nutrient_relief | signal_nutrient_stress ± |
| Photo physiology | photo_stress / photo_recovery | signal_photo_stress ± |
| Shared environment | env_context_notice | **delta 0** (context only) |

Causal rule: measurements with time_num <= checkpoint day only; stale > 14d => no fire; missing != 0.

## Summary table

| Metric | RW0 | RW1 | RW2 |
|---|---|---|---|
| Checkpoints | 128 | 128 | 128 |
| Total evidence events | 87 | 90 | 84 |
| Positive obs | 36 | 49 | 38 |
| Negative obs | 33 | 23 | 28 |
| Env notices (shared) | 18 | 18 | 18 |
| First growth day | 7 | 7 | 19 |
| First decline day | 79 | 49 | 9 |
| First nitrate depletion | 7 | 7 | 7 |
| First photo stress | 35 | 35 | 35 |
| First photo recovery | 25 | 25 | 25 |
| Saw IMPROVING* DoT | YES | YES | YES |
| Saw DETERIORATING* DoT | YES | YES | YES |
| Reversal/recovery pattern | YES | YES | YES |
| Direction transitions | 34 | 21 | 37 |
| Phase transitions | 2 | 2 | 4 |
| Material changes (count) | 3 | 3 | 5 |
| Decision candidates (count) | 1 | 1 | 3 |
| Sparse/uncertain checkpoints | 10 | 10 | 10 |

Shared env notice days identical across RW: **YES** (expected YES — not three independent biological env events).

## Raceway 0 (algae-rw0)

### Events by kind

- biomass_decline: 9
- biomass_growth: 16
- env_context_notice: 18
- nutrient_depletion: 12
- nutrient_relief: 11
- photo_recovery: 9
- photo_stress: 12

### Phase transitions

- day 25: insufficient_data → stable
- day 27: stable → developing

### Direction transitions (subset)

- day 7: UNKNOWN → IMPROVING
- day 9: IMPROVING → STABLE
- day 17: STABLE → IMPROVING
- day 19: IMPROVING → STABLE
- day 27: STABLE → IMPROVING
- day 29: IMPROVING → STABLE
- day 37: STABLE → IMPROVING
- day 39: IMPROVING → STABLE
- day 47: STABLE → IMPROVING
- day 49: IMPROVING → STABLE
- day 59: STABLE → SLIGHTLY_IMPROVING
- day 61: SLIGHTLY_IMPROVING → STABLE
- day 79: STABLE → SLIGHTLY_DETERIORATING
- day 81: SLIGHTLY_DETERIORATING → STABLE
- day 89: STABLE → DETERIORATING
- day 91: DETERIORATING → STABLE
- day 99: STABLE → DETERIORATING
- day 101: DETERIORATING → STABLE
- day 113: STABLE → IMPROVING
- day 115: IMPROVING → STABLE
- day 123: STABLE → IMPROVING
- day 125: IMPROVING → STABLE
- day 133: STABLE → IMPROVING
- day 135: IMPROVING → STABLE
- day 163: STABLE → SLIGHTLY_DETERIORATING
- day 165: SLIGHTLY_DETERIORATING → STABLE
- day 173: STABLE → SLIGHTLY_DETERIORATING
- day 175: SLIGHTLY_DETERIORATING → STABLE
- day 183: STABLE → SLIGHTLY_IMPROVING
- day 185: SLIGHTLY_IMPROVING → STABLE
- day 233: STABLE → DETERIORATING
- day 235: DETERIORATING → STABLE
- day 253: STABLE → SLIGHTLY_DETERIORATING
- day 255: SLIGHTLY_DETERIORATING → STABLE

### Reversal examples

- day 79: deterioration after improvement (SLIGHTLY_DETERIORATING)
- day 89: deterioration after improvement (DETERIORATING)
- day 99: deterioration after improvement (DETERIORATING)
- day 113: recovery/improvement after deterioration (IMPROVING)
- day 123: recovery/improvement after deterioration (IMPROVING)
- day 133: recovery/improvement after deterioration (IMPROVING)
- day 163: deterioration after improvement (SLIGHTLY_DETERIORATING)
- day 173: deterioration after improvement (SLIGHTLY_DETERIORATING)

### Timeline (every 10th checkpoint + all transition days)

| day | direction | phase | vitality | biomass | new events |
|---|---|---|---|---|---|
| 5 | UNKNOWN | insufficient_data | 56.0 | 20.0 | — |
| 7 | IMPROVING | insufficient_data | 60.8 | 30.0 | biomass_growth,nutrient_depletion |
| 9 | STABLE | insufficient_data | 60.8 | 30.0 | — |
| 17 | IMPROVING | insufficient_data | 66.8 | 40.0 | biomass_growth,nutrient_relief |
| 19 | STABLE | insufficient_data | 66.8 | 40.0 | — |
| 25 | STABLE | stable | 66.8 | 40.0 | photo_recovery |
| 27 | IMPROVING | developing | 72.5 | 50.0 | biomass_growth,nutrient_relief,env_context_notice |
| 29 | STABLE | developing | 72.5 | 50.0 | — |
| 37 | IMPROVING | developing | 78.0 | 60.0 | biomass_growth,nutrient_relief |
| 39 | STABLE | developing | 78.0 | 60.0 | — |
| 45 | STABLE | developing | 76.0 | 60.0 | photo_stress |
| 47 | IMPROVING | developing | 81.5 | 70.0 | biomass_growth,nutrient_depletion,env_context_notice |
| 49 | STABLE | developing | 81.5 | 70.0 | — |
| 59 | SLIGHTLY_IMPROVING | developing | 82.8 | 76.0 | biomass_growth |
| 61 | STABLE | developing | 82.8 | 76.0 | — |
| 65 | STABLE | developing | 82.8 | 76.0 | env_context_notice |
| 79 | SLIGHTLY_DETERIORATING | developing | 76.5 | 71.8 | biomass_decline |
| 81 | STABLE | developing | 76.5 | 71.8 | nutrient_relief |
| 85 | STABLE | developing | 76.5 | 71.8 | env_context_notice |
| 89 | DETERIORATING | developing | 71.9 | 59.8 | biomass_decline,photo_recovery |
| 91 | STABLE | developing | 71.9 | 59.8 | nutrient_depletion |
| 99 | DETERIORATING | developing | 64.7 | 47.8 | biomass_decline,photo_stress |
| 101 | STABLE | developing | 64.7 | 47.8 | — |
| 105 | STABLE | developing | 64.7 | 47.8 | env_context_notice |
| 113 | IMPROVING | developing | 69.0 | 57.8 | biomass_growth,nutrient_relief,photo_stress |
| 115 | STABLE | developing | 69.0 | 57.8 | — |
| 123 | IMPROVING | developing | 74.5 | 67.8 | biomass_growth,nutrient_depletion |
| 125 | STABLE | developing | 74.5 | 67.8 | — |
| 133 | IMPROVING | developing | 79.4 | 77.8 | biomass_growth,nutrient_relief |
| 135 | STABLE | developing | 79.4 | 77.8 | — |
| 145 | STABLE | developing | 80.9 | 83.8 | — |
| 163 | SLIGHTLY_DETERIORATING | developing | 78.1 | 79.6 | biomass_decline,nutrient_depletion |
| 165 | STABLE | developing | 78.1 | 79.6 | — |
| 173 | SLIGHTLY_DETERIORATING | developing | 76.0 | 72.4 | biomass_decline,nutrient_relief |
| 175 | STABLE | developing | 76.0 | 72.4 | — |
| 183 | SLIGHTLY_IMPROVING | developing | 77.3 | 78.4 | biomass_growth |
| 185 | STABLE | developing | 76.5 | 78.4 | nutrient_depletion |
| 205 | STABLE | developing | 82.3 | 84.4 | nutrient_depletion |
| 225 | STABLE | developing | 83.0 | 83.8 | nutrient_depletion,photo_recovery |
| 233 | DETERIORATING | developing | 76.4 | 71.8 | biomass_decline |
| 235 | STABLE | developing | 76.4 | 71.8 | — |
| 245 | STABLE | developing | 73.3 | 68.2 | — |
| 253 | SLIGHTLY_DETERIORATING | developing | 68.7 | 61.0 | biomass_decline,photo_stress |
| 255 | STABLE | developing | 68.7 | 61.0 | — |
| 259 | STABLE | developing | 69.3 | 61.0 | — |

## Raceway 1 (algae-rw1)

### Events by kind

- biomass_decline: 3
- biomass_growth: 22
- env_context_notice: 18
- nutrient_depletion: 11
- nutrient_relief: 13
- photo_recovery: 14
- photo_stress: 9

### Phase transitions

- day 25: insufficient_data → stable
- day 27: stable → developing

### Direction transitions (subset)

- day 7: UNKNOWN → STABLE
- day 17: STABLE → IMPROVING
- day 19: IMPROVING → STABLE
- day 27: STABLE → IMPROVING
- day 29: IMPROVING → STABLE
- day 37: STABLE → IMPROVING
- day 39: IMPROVING → STABLE
- day 49: STABLE → SLIGHTLY_DETERIORATING
- day 51: SLIGHTLY_DETERIORATING → STABLE
- day 61: STABLE → IMPROVING
- day 63: IMPROVING → STABLE
- day 71: STABLE → IMPROVING
- day 73: IMPROVING → STABLE
- day 81: STABLE → IMPROVING
- day 83: IMPROVING → STABLE
- day 91: STABLE → SLIGHTLY_IMPROVING
- day 93: SLIGHTLY_IMPROVING → STABLE
- day 111: STABLE → SLIGHTLY_IMPROVING
- day 113: SLIGHTLY_IMPROVING → STABLE
- day 121: STABLE → SLIGHTLY_IMPROVING
- day 123: SLIGHTLY_IMPROVING → STABLE

### Reversal examples

- day 49: deterioration after improvement (SLIGHTLY_DETERIORATING)
- day 61: recovery/improvement after deterioration (IMPROVING)
- day 71: recovery/improvement after deterioration (IMPROVING)
- day 81: recovery/improvement after deterioration (IMPROVING)
- day 91: recovery/improvement after deterioration (SLIGHTLY_IMPROVING)
- day 111: recovery/improvement after deterioration (SLIGHTLY_IMPROVING)
- day 121: recovery/improvement after deterioration (SLIGHTLY_IMPROVING)
- biomass_growth@7 then biomass_decline@49

### Timeline (every 10th checkpoint + all transition days)

| day | direction | phase | vitality | biomass | new events |
|---|---|---|---|---|---|
| 5 | UNKNOWN | insufficient_data | 56.0 | 20.0 | — |
| 7 | STABLE | insufficient_data | 58.5 | 26.0 | biomass_growth,nutrient_depletion |
| 17 | IMPROVING | insufficient_data | 64.7 | 36.0 | biomass_growth,nutrient_relief |
| 19 | STABLE | insufficient_data | 64.7 | 36.0 | — |
| 25 | STABLE | stable | 64.7 | 36.0 | photo_recovery |
| 27 | IMPROVING | developing | 70.3 | 46.0 | biomass_growth,nutrient_relief,env_context_notice |
| 29 | STABLE | developing | 70.3 | 46.0 | — |
| 37 | IMPROVING | developing | 75.8 | 56.0 | biomass_growth,nutrient_relief |
| 39 | STABLE | developing | 75.8 | 56.0 | — |
| 45 | STABLE | developing | 74.6 | 56.0 | photo_stress |
| 49 | SLIGHTLY_DETERIORATING | developing | 70.6 | 48.8 | biomass_decline |
| 51 | STABLE | developing | 70.6 | 48.8 | — |
| 61 | IMPROVING | developing | 77.3 | 58.8 | biomass_growth |
| 63 | STABLE | developing | 77.3 | 58.8 | — |
| 65 | STABLE | developing | 76.1 | 58.8 | photo_stress,env_context_notice |
| 71 | IMPROVING | developing | 81.6 | 68.8 | biomass_growth |
| 73 | STABLE | developing | 81.6 | 68.8 | — |
| 81 | IMPROVING | developing | 85.9 | 78.8 | biomass_growth |
| 83 | STABLE | developing | 85.9 | 78.8 | — |
| 85 | STABLE | developing | 83.9 | 78.8 | photo_stress,env_context_notice |
| 91 | SLIGHTLY_IMPROVING | developing | 87.2 | 84.8 | biomass_growth |
| 93 | STABLE | developing | 87.2 | 84.8 | — |
| 105 | STABLE | developing | 90.7 | 87.8 | env_context_notice |
| 111 | SLIGHTLY_IMPROVING | developing | 96.2 | 93.8 | biomass_growth |
| 113 | STABLE | developing | 96.2 | 93.8 | — |
| 121 | SLIGHTLY_IMPROVING | developing | 99.6 | 99.8 | biomass_growth |
| 123 | STABLE | developing | 99.6 | 99.8 | — |
| 125 | STABLE | developing | 99.6 | 99.8 | — |
| 145 | STABLE | developing | 98.4 | 100.0 | — |
| 165 | STABLE | developing | 96.3 | 100.0 | — |
| 185 | STABLE | developing | 97.0 | 100.0 | — |
| 205 | STABLE | developing | 99.0 | 100.0 | — |
| 225 | STABLE | developing | 96.7 | 100.0 | nutrient_depletion |
| 245 | STABLE | developing | 97.3 | 100.0 | — |
| 259 | STABLE | developing | 97.9 | 100.0 | — |

## Raceway 2 (algae-rw2)

### Events by kind

- biomass_decline: 9
- biomass_growth: 15
- env_context_notice: 18
- nutrient_depletion: 10
- nutrient_relief: 11
- photo_recovery: 12
- photo_stress: 9

### Phase transitions

- day 25: insufficient_data → stable
- day 49: stable → developing
- day 79: developing → stable
- day 125: stable → developing

### Direction transitions (subset)

- day 7: UNKNOWN → STABLE
- day 9: STABLE → DETERIORATING
- day 11: DETERIORATING → STABLE
- day 19: STABLE → IMPROVING
- day 21: IMPROVING → STABLE
- day 29: STABLE → IMPROVING
- day 31: IMPROVING → STABLE
- day 39: STABLE → IMPROVING
- day 41: IMPROVING → STABLE
- day 49: STABLE → IMPROVING
- day 51: IMPROVING → STABLE
- day 59: STABLE → SLIGHTLY_IMPROVING
- day 61: SLIGHTLY_IMPROVING → STABLE
- day 69: STABLE → SLIGHTLY_DETERIORATING
- day 71: SLIGHTLY_DETERIORATING → STABLE
- day 89: STABLE → DETERIORATING
- day 91: DETERIORATING → STABLE
- day 105: STABLE → SLIGHTLY_IMPROVING
- day 107: SLIGHTLY_IMPROVING → STABLE
- day 125: STABLE → SLIGHTLY_IMPROVING
- day 127: SLIGHTLY_IMPROVING → STABLE
- day 135: STABLE → SLIGHTLY_IMPROVING
- day 137: SLIGHTLY_IMPROVING → STABLE
- day 179: STABLE → SLIGHTLY_IMPROVING
- day 181: SLIGHTLY_IMPROVING → STABLE
- day 189: STABLE → SLIGHTLY_IMPROVING
- day 191: SLIGHTLY_IMPROVING → STABLE
- day 199: STABLE → SLIGHTLY_IMPROVING
- day 201: SLIGHTLY_IMPROVING → STABLE
- day 209: STABLE → SLIGHTLY_DETERIORATING
- day 211: SLIGHTLY_DETERIORATING → STABLE
- day 219: STABLE → SLIGHTLY_DETERIORATING
- day 221: SLIGHTLY_DETERIORATING → STABLE
- day 229: STABLE → SLIGHTLY_DETERIORATING
- day 231: SLIGHTLY_DETERIORATING → STABLE
- day 249: STABLE → SLIGHTLY_IMPROVING
- day 251: SLIGHTLY_IMPROVING → STABLE

### Reversal examples

- day 19: recovery/improvement after deterioration (IMPROVING)
- day 29: recovery/improvement after deterioration (IMPROVING)
- day 39: recovery/improvement after deterioration (IMPROVING)
- day 49: recovery/improvement after deterioration (IMPROVING)
- day 59: recovery/improvement after deterioration (SLIGHTLY_IMPROVING)
- day 69: deterioration after improvement (SLIGHTLY_DETERIORATING)
- day 89: deterioration after improvement (DETERIORATING)
- day 105: recovery/improvement after deterioration (SLIGHTLY_IMPROVING)

### Timeline (every 10th checkpoint + all transition days)

| day | direction | phase | vitality | biomass | new events |
|---|---|---|---|---|---|
| 5 | UNKNOWN | insufficient_data | 56.0 | 20.0 | — |
| 7 | STABLE | insufficient_data | 55.3 | 20.0 | nutrient_depletion |
| 9 | DETERIORATING | insufficient_data | 48.6 | 8.0 | biomass_decline |
| 11 | STABLE | insufficient_data | 48.6 | 8.0 | — |
| 19 | IMPROVING | insufficient_data | 54.8 | 18.0 | biomass_growth |
| 21 | STABLE | insufficient_data | 54.8 | 18.0 | — |
| 25 | STABLE | stable | 54.8 | 18.0 | photo_recovery |
| 29 | IMPROVING | stable | 60.4 | 28.0 | biomass_growth |
| 31 | STABLE | stable | 60.4 | 28.0 | — |
| 39 | IMPROVING | stable | 65.9 | 38.0 | biomass_growth |
| 41 | STABLE | stable | 65.9 | 38.0 | — |
| 45 | STABLE | stable | 65.9 | 38.0 | — |
| 49 | IMPROVING | developing | 71.4 | 48.0 | biomass_growth |
| 51 | STABLE | developing | 71.4 | 48.0 | — |
| 59 | SLIGHTLY_IMPROVING | developing | 74.7 | 54.0 | biomass_growth |
| 61 | STABLE | developing | 74.7 | 54.0 | — |
| 65 | STABLE | developing | 74.7 | 54.0 | env_context_notice |
| 69 | SLIGHTLY_DETERIORATING | developing | 70.7 | 46.8 | biomass_decline |
| 71 | STABLE | developing | 70.7 | 46.8 | nutrient_relief |
| 79 | STABLE | stable | 68.8 | 43.2 | biomass_decline |
| 85 | STABLE | stable | 68.8 | 43.2 | env_context_notice |
| 89 | DETERIORATING | stable | 60.2 | 31.2 | biomass_decline |
| 91 | STABLE | stable | 60.2 | 31.2 | nutrient_depletion |
| 105 | SLIGHTLY_IMPROVING | stable | 61.5 | 37.2 | biomass_growth,nutrient_relief,env_context_notice |
| 107 | STABLE | stable | 63.5 | 37.2 | photo_recovery |
| 125 | SLIGHTLY_IMPROVING | developing | 70.4 | 46.2 | biomass_growth |
| 127 | STABLE | developing | 70.4 | 46.2 | nutrient_relief,env_context_notice |
| 135 | SLIGHTLY_IMPROVING | developing | 73.1 | 52.2 | biomass_growth |
| 137 | STABLE | developing | 73.1 | 52.2 | nutrient_relief,env_context_notice |
| 145 | STABLE | developing | 72.5 | 52.2 | — |
| 165 | STABLE | developing | 73.4 | 51.6 | — |
| 179 | SLIGHTLY_IMPROVING | developing | 77.7 | 60.6 | biomass_growth |
| 181 | STABLE | developing | 77.7 | 60.6 | — |
| 185 | STABLE | developing | 78.3 | 60.6 | — |
| 189 | SLIGHTLY_IMPROVING | developing | 81.6 | 66.6 | biomass_growth |
| 191 | STABLE | developing | 81.6 | 66.6 | — |
| 199 | SLIGHTLY_IMPROVING | developing | 84.2 | 72.6 | biomass_growth |
| 201 | STABLE | developing | 84.2 | 72.6 | — |
| 205 | STABLE | developing | 83.4 | 72.6 | — |
| 209 | SLIGHTLY_DETERIORATING | developing | 79.5 | 65.4 | biomass_decline |
| 211 | STABLE | developing | 79.5 | 65.4 | — |
| 219 | SLIGHTLY_DETERIORATING | developing | 74.0 | 58.2 | biomass_decline |
| 221 | STABLE | developing | 74.0 | 58.2 | — |
| 225 | STABLE | developing | 74.0 | 58.2 | — |
| 229 | SLIGHTLY_DETERIORATING | developing | 70.0 | 51.0 | biomass_decline |
| 231 | STABLE | developing | 70.0 | 51.0 | — |
| 245 | STABLE | developing | 68.1 | 47.4 | photo_recovery |
| 249 | SLIGHTLY_IMPROVING | developing | 71.4 | 53.4 | biomass_growth |
| 251 | STABLE | developing | 71.4 | 53.4 | — |
| 259 | STABLE | developing | 72.0 | 53.4 | — |

## Headline observations

- **Positive development observed:** YES
- **Deterioration observed:** YES
- **Recovery/reversal observed:** YES
- **Asynchronous evidence handled:** YES (native time_num; per-series staleness; PAM delayed start => null)
- **Shared env not triple-counted as biology:** YES (identical notice schedule; structural delta 0)

## Portability verdict

**Fourth-domain portability: SUPPORTED**

**PENOCH core modification justified: NO**

Core accumulated bidirectional impacts, emitted direction on vitality/biomass, and edge-triggered material changes without domain-specific code paths.

## Integrity

- Core: frozen post-integrity (verify via tests)
- Milling / C-MAPSS / SEUS: untouched
- Generated: 2026-08-26T17:33:06.807Z
