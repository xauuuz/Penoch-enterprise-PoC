/**
 * Injectable ID generation (spec §27): tests inject a deterministic generator;
 * the default uses a monotonic counter + random suffix and is explicitly
 * NON-deterministic — computed state never depends on it.
 */
export type IdGenerator = () => string;

let fallbackCounter = 0;

export function createDefaultIdGenerator(prefix: string): IdGenerator {
  return () => {
    fallbackCounter += 1;
    return `${prefix}_${fallbackCounter}_${Math.random().toString(36).slice(2, 10)}`;
  };
}

export function createSequentialIdGenerator(prefix: string, start = 1): IdGenerator {
  let next = start;
  return () => `${prefix}_${next++}`;
}
