/**
 * VISUAL LAB — dataset registry.
 *
 * Built-in datasets appear only when their source files are actually present.
 * User datasets come from manifests on disk and are ALWAYS UNMAPPED.
 */
import type { LabStore } from '../store.js';
import type { LabDatasetBridge } from './types.js';
import { MILLING_DATASET_ID, millingAvailable, millingBridge } from './milling.js';
import { CMAPSS_DATASET_ID, cmapssAvailable, cmapssBridge } from './cmapss.js';
import { ALGAE_DATASET_ID, algaeAvailable, algaeBridge } from './algae.js';
import { createUserBridge } from './user.js';

export interface Registry {
  list(): LabDatasetBridge[];
  get(datasetId: string): LabDatasetBridge | null;
}

export const BUILTIN_DATASET_IDS = [CMAPSS_DATASET_ID, MILLING_DATASET_ID, ALGAE_DATASET_ID] as const;

export function createRegistry(store: LabStore): Registry {
  const builtins = (): LabDatasetBridge[] => {
    const out: LabDatasetBridge[] = [];
    if (cmapssAvailable()) out.push(cmapssBridge);
    if (millingAvailable()) out.push(millingBridge);
    if (algaeAvailable()) out.push(algaeBridge);
    return out;
  };

  return {
    list(): LabDatasetBridge[] {
      const user = store.listManifests().map(createUserBridge);
      return [...builtins(), ...user];
    },
    get(datasetId: string): LabDatasetBridge | null {
      const builtin = builtins().find((b) => b.summary.id === datasetId);
      if (builtin) return builtin;
      const manifest = store.readManifest(datasetId);
      return manifest ? createUserBridge(manifest) : null;
    }
  };
}

export { MILLING_DATASET_ID, CMAPSS_DATASET_ID, ALGAE_DATASET_ID };
export { UNMAPPED_REFUSAL } from './user.js';
