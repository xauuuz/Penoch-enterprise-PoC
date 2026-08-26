/**
 * PENOCH CORE — Layer A: Raw Evidence references.
 *
 * Raw evidence itself lives OUTSIDE the engine (files, databases, documents).
 * The engine only ever holds immutable *references* to it. Every accepted
 * structural observation MUST carry at least one EvidenceReference — this is a
 * hard invariant enforced at confirmation time and re-checked by the engine.
 */
export type EvidenceSourceType =
  | 'csv'
  | 'database'
  | 'document'
  | 'sensor'
  | 'api'
  | 'manual'
  | (string & {});

export interface EvidenceReference {
  readonly id: string;
  readonly sourceType: EvidenceSourceType;
  /** Identifier of the source within its type (file name, table name, document id...). */
  readonly sourceId: string;
  /** Precise locator inside the source ("row:418", "pk:88372", "page:17"). */
  readonly location: string;
  /** Optional ISO-8601 timestamp of when the underlying evidence was produced. */
  readonly timestamp?: string;
  /** Optional free-form metadata preserved verbatim for audit purposes. */
  readonly metadata?: Readonly<Record<string, unknown>>;
}
