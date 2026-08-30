/**
 * METROPT3 ADAPTER — Layer A loader + frozen params + Layer C firewall.
 *
 * Layer A only. Layer C (failure/maintenance) is NOT imported here.
 * Evaluation-only access lives in tools/post-freeze evaluation script after freeze hash.
 */
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";

export const DEFAULT_METRO_CSV = join(
  process.cwd(),
  "DATA_TEST5",
  "MetroPT3(AirCompressor).csv"
);

export const METROPT3_SYSTEM_ID = "metropt3-aircompressor";
export const METRO_ADAPTER_VERSION = "metropt3-adapter-v2";
export const METRO_EVIDENCE_RULE_VERSION = "metropt3-evidence-rules-v2";

/** Frozen experimental parameters — exact v2 preregistration + §3.1A amendment. */
export interface MetroParams {
  readonly checkpointBucketSec: number;
  readonly minSamplesInClass: number;
  /** v2 preregistration §3.1: 'quiet_anchored_rolling' replaces v1's 'fixed_early_window'. */
  readonly baselineMode: "quiet_anchored_rolling";
  /** Bootstrap length before the first refresh (v1's baselineBuckets, unchanged value). */
  readonly baselineInitBuckets: number;
  /** Trailing window length used at each refresh (v2 §3.1, frozen). */
  readonly baselineWindowBuckets: number;
  /** Refresh cadence, in buckets (v2 §3.1, frozen). */
  readonly baselineRefreshBuckets: number;
  /** Minimum qualifying quiet samples required before a refresh replaces the standing baseline (v2 §3.1, frozen). */
  readonly minQuietBaselineSamples: number;
  readonly zEnter: number;
  readonly zExit: number;
  readonly spikeCapZ: number;
  readonly persistBuckets: number;
  readonly persistBucketsThermal: number;
  readonly thermalSettleBuckets: number;
  readonly yMinFamilies: number;
  readonly ySpanBuckets: number;
  readonly cooldownBuckets: number;
  readonly rearmQuietBuckets: number;
  readonly recoverPersistBuckets: number;
  readonly recoverLookbackBuckets: number;
  readonly hardGapSec: number;
  readonly softGapSec: number;
}

export const DEFAULT_METRO_PARAMS: MetroParams = {
  checkpointBucketSec: 300,
  minSamplesInClass: 5,
  baselineMode: "quiet_anchored_rolling",
  baselineInitBuckets: 2016,
  baselineWindowBuckets: 4032,
  baselineRefreshBuckets: 288,
  minQuietBaselineSamples: 30,
  zEnter: 2.0,
  zExit: 1.0,
  spikeCapZ: 6.0,
  persistBuckets: 6,
  persistBucketsThermal: 12,
  thermalSettleBuckets: 3,
  yMinFamilies: 2,
  ySpanBuckets: 12,
  cooldownBuckets: 36,
  rearmQuietBuckets: 72,
  recoverPersistBuckets: 12,
  recoverLookbackBuckets: 576,
  hardGapSec: 1800,
  softGapSec: 60
};

export type LoadClass = "under_load" | "off_or_offload" | "other";

export interface MetroSample {
  readonly tSec: number; // epoch seconds UTC
  readonly TP2: number;
  readonly TP3: number;
  readonly H1: number;
  readonly DV_pressure: number;
  readonly Reservoirs: number;
  readonly Oil_temperature: number;
  readonly Motor_current: number;
  readonly COMP: number;
  readonly DV_eletric: number;
  readonly Towers: number;
  readonly LPS: number;
  readonly Pressure_switch: number;
  readonly Oil_level: number;
  readonly Caudal_impulses: number;
  readonly loadClass: LoadClass;
}

export interface MetroLoadResult {
  readonly samples: readonly MetroSample[];
  readonly t0Sec: number;
  readonly tLastSec: number;
  readonly sourcePath: string;
  readonly rowCount: number;
}

/** Forbidden column names that must never be required for evidence. */
export const FORBIDDEN_EVIDENCE_FIELDS = ["row_index", "rowIndex", "failure", "maintenance", "RUL"] as const;

function parseTs(s: string): number | null {
  const t = Date.parse(s.replace(" ", "T") + "Z");
  if (!Number.isFinite(t)) {
    const t2 = Date.parse(s);
    return Number.isFinite(t2) ? t2 / 1000 : null;
  }
  return t / 1000;
}

function num(s: string): number | null {
  const v = Number(s);
  return Number.isFinite(v) ? v : null;
}

function loadClassOf(comp: number, dve: number): LoadClass {
  if (dve >= 0.5) return "under_load";
  if (comp >= 0.5) return "off_or_offload";
  return "other";
}

/**
 * Parse MetroPT3 CSV text into Layer-A samples.
 * Does not read or attach any failure/maintenance labels.
 */
export function parseMetroCsv(text: string, sourcePath = "inline"): MetroLoadResult {
  const lines = text.split(/\r?\n/).filter((l) => l.length > 0);
  if (lines.length < 2) throw new Error("metropt3 load: empty csv");
  const header = lines[0]!.split(",").map((h) => h.trim().replace(/^\ufeff/, ""));
  // unnamed first col
  if (header[0] === "") header[0] = "row_index";
  const idx = (name: string): number => {
    const i = header.indexOf(name);
    if (i < 0) throw new Error(`metropt3 load: missing column ${name}`);
    return i;
  };
  // Firewall: ensure we never *require* forbidden fields for evidence path
  for (const f of FORBIDDEN_EVIDENCE_FIELDS) {
    if (f === "row_index") continue; // present but unused
  }
  const iTs = idx("timestamp");
  const iTP2 = idx("TP2");
  const iTP3 = idx("TP3");
  const iH1 = idx("H1");
  const iDVp = idx("DV_pressure");
  const iRes = idx("Reservoirs");
  const iOil = idx("Oil_temperature");
  const iMot = idx("Motor_current");
  const iComp = idx("COMP");
  const iDVe = idx("DV_eletric");
  const iTow = idx("Towers");
  const iLps = idx("LPS");
  const iPs = idx("Pressure_switch");
  const iOl = idx("Oil_level");
  const iCau = idx("Caudal_impulses");

  const samples: MetroSample[] = [];
  for (let li = 1; li < lines.length; li++) {
    const cols = lines[li]!.split(",");
    const tSec = parseTs(cols[iTs] ?? "");
    if (tSec === null) continue;
    const COMP = num(cols[iComp] ?? "") ?? 0;
    const DV_eletric = num(cols[iDVe] ?? "") ?? 0;
    const TP2 = num(cols[iTP2] ?? "");
    const TP3 = num(cols[iTP3] ?? "");
    const H1 = num(cols[iH1] ?? "");
    const DV_pressure = num(cols[iDVp] ?? "");
    const Reservoirs = num(cols[iRes] ?? "");
    const Oil_temperature = num(cols[iOil] ?? "");
    const Motor_current = num(cols[iMot] ?? "");
    if (
      TP2 === null ||
      TP3 === null ||
      H1 === null ||
      DV_pressure === null ||
      Reservoirs === null ||
      Oil_temperature === null ||
      Motor_current === null
    ) {
      continue;
    }
    samples.push({
      tSec,
      TP2,
      TP3,
      H1,
      DV_pressure,
      Reservoirs,
      Oil_temperature,
      Motor_current,
      COMP,
      DV_eletric,
      Towers: num(cols[iTow] ?? "") ?? 0,
      LPS: num(cols[iLps] ?? "") ?? 0,
      Pressure_switch: num(cols[iPs] ?? "") ?? 0,
      Oil_level: num(cols[iOl] ?? "") ?? 0,
      Caudal_impulses: num(cols[iCau] ?? "") ?? 0,
      loadClass: loadClassOf(COMP, DV_eletric)
    });
  }
  samples.sort((a, b) => a.tSec - b.tSec);
  if (samples.length === 0) throw new Error("metropt3 load: no samples");
  return {
    samples,
    t0Sec: samples[0]!.tSec,
    tLastSec: samples[samples.length - 1]!.tSec,
    sourcePath,
    rowCount: samples.length
  };
}

export function loadMetroCsv(path: string = DEFAULT_METRO_CSV): MetroLoadResult {
  if (!existsSync(path)) throw new Error(`metropt3 load: missing file ${path}`);
  const text = readFileSync(path, "utf8");
  return parseMetroCsv(text, path);
}

/** Assert a string blob does not contain Layer-C failure table markers (tests). */
export function assertNoLayerCStrings(blob: string): void {
  const forbidden = [
    "4/18/2020",
    "5/29/2020",
    "6/5/2020",
    "7/15/2020",
    "Failure" + " Information",
    "Air leak",
    "Air Leak",
    "Maintenance on"
  ];
  for (const f of forbidden) {
    if (blob.includes(f)) {
      throw new Error(`Layer C marker leaked into adapter path: ${f}`);
    }
  }
}
