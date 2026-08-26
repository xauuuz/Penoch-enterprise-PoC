/**
 * PENOCH CORE — Deterministic hashing & canonical serialization.
 *
 * Pure TypeScript, dependency-free, platform-stable:
 * - canonicalJson: keys sorted lexicographically; arrays keep order;
 *   undefined FORBIDDEN (throws); numbers serialized via JS shortest-round-trip
 *   form (ECMAScript Number::toString), which is deterministic per value.
 * - fnv1a64: FNV-1a 64-bit over UTF-8 bytes, hex-encoded, zero-padded to 16 chars.
 *
 * NOTE: FNV-1a64 is adequate for identity/traceability in this POC. Production
 * should swap in SHA-256 behind the same interface without touching call sites.
 */

class CanonicalizationError extends Error {
  constructor(path: string, reason: string) {
    super(`canonicalJson: ${reason} at ${path}`);
    this.name = 'CanonicalizationError';
  }
}

export function canonicalJson(value: unknown, path = '$'): string {
  if (value === null) return 'null';

  const t = typeof value;
  switch (t) {
    case 'undefined':
      throw new CanonicalizationError(path, 'undefined is not representable');
    case 'number': {
      const n = value as number;
      if (!Number.isFinite(n)) {
        throw new CanonicalizationError(path, `non-finite number ${n}`);
      }
      return n.toString(10);
    }
    case 'boolean':
      return (value as boolean) ? 'true' : 'false';
    case 'string':
      return JSON.stringify(value as string);
    case 'bigint':
      return (value as bigint).toString(10);
    default:
      break;
  }

  if (Array.isArray(value)) {
    const items = value.map((item, i) => canonicalJson(item, `${path}[${i}]`));
    return `[${items.join(',')}]`;
  }

  if (t === 'object') {
    const obj = value as Record<string, unknown>;
    const keys = Object.keys(obj).sort();
    const parts: string[] = [];
    for (const key of keys) {
      const v = obj[key];
      if (v === undefined) continue; // canonical form drops absent optional fields
      parts.push(`${JSON.stringify(key)}:${canonicalJson(v, `${path}.${key}`)}`);
    }
    return `{${parts.join(',')}}`;
  }

  throw new CanonicalizationError(path, `unsupported type ${t}`);
}

const FNV_OFFSET_BASIS_64 = 0xcbf29ce484222325n;
const FNV_PRIME_64 = 0x100000001b3n;
const MASK_64 = 0xffffffffffffffffn;

export function fnv1a64Hex(input: string): string {
  let hash = FNV_OFFSET_BASIS_64;
  const bytes = new TextEncoder().encode(input);
  for (const byte of bytes) {
    hash ^= BigInt(byte);
    hash = (hash * FNV_PRIME_64) & MASK_64;
  }
  return hash.toString(16).padStart(16, '0');
}

export function stableHash(value: unknown): string {
  return fnv1a64Hex(canonicalJson(value));
}
