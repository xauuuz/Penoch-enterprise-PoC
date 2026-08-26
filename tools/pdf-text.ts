/**
 * Minimal deterministic PDF text extractor for Readme.pdf (Milestone 3).
 * Inflates FlateDecode streams and harvests Tj/TJ string operators.
 * Good enough for machine-generated report PDFs; not a general PDF renderer.
 */
import { readFileSync } from 'node:fs';
import { inflateSync, inflateRawSync } from 'node:zlib';

function extractStreams(buf: Buffer): Buffer[] {
  const out: Buffer[] = [];
  let i = 0;
  while (true) {
    const s = buf.indexOf('stream', i);
    if (s === -1) break;
    let dataStart = s + 6;
    if (buf[dataStart] === 0x0d) dataStart++;
    if (buf[dataStart] === 0x0a) dataStart++;
    const e = buf.indexOf('endstream', dataStart);
    if (e === -1) break;
    out.push(buf.subarray(dataStart, e));
    i = e + 9;
  }
  return out;
}

function decode(streamBuf: Buffer): string | null {
  // Detect zlib header (0x78 common) then raw deflate fallback.
  const tryInflate = (fn: typeof inflateSync): Buffer | null => {
    try { return fn(streamBuf); } catch { return null; }
  };
  const inflated =
    streamBuf[0] === 0x78 ? tryInflate(inflateSync) ?? tryInflate(inflateRawSync)
      : tryInflate(inflateSync) ?? tryInflate(inflateRawSync);
  return inflated ? inflated.toString('latin1') : null;
}

function harvestTextOperators(content: string): string {
  const parts: string[] = [];
  const pushStr = (raw: string): void => {
    let s = raw.replace(/\\([nrtbf()\\])/g, (_m, c) => ({
      n: '\n', r: '\r', t: ' ', b: ' ', f: ' ', '(': '(', ')': ')', '\\': '\\'
    } as Record<string, string>)[c] ?? c);
    s = s.replace(/\\([0-7]{1,3})/g, (_m, o) => String.fromCharCode(parseInt(o, 8)));
    parts.push(s);
  };
  const tjArray = /\[((?:[^\[\]]|\\.)*)\]\s*TJ/g;
  const tjSingle = /\(((?:\\.|[^\\())])*)\)\s*(?:Tj|'|")/g;
  let m: RegExpExecArray | null;
  while ((m = tjSingle.exec(content)) !== null) pushStr(m[1]);
  while ((m = tjArray.exec(content)) !== null) {
    const inner = m[1];
    const strRe = /\(((?:\\.|[^\\())])*)\)/g;
    let sm: RegExpExecArray | null;
    while ((sm = strRe.exec(inner)) !== null) pushStr(sm[1]);
  }
  return parts.join(' ').replace(/[ \t]+/g, ' ').replace(/\n{2,}/g, '\n').trim();
}

export function extractPdfText(path: string): string {
  const buf = readFileSync(path);
  const texts: string[] = [];
  for (const stream of extractStreams(buf)) {
    const content = decode(stream);
    if (!content) continue;
    if (!/(Tj|TJ)\s/.test(content) && !content.includes('BT')) continue;
    const harvested = harvestTextOperators(content);
    if (harvested.length > 0) texts.push(harvested);
  }
  return texts.join('\n\n');
}

if (process.argv[1]?.endsWith('pdf-text.ts')) {
  const target = process.argv[2] ?? 'DATA_TEST2/Readme.pdf';
  process.stdout.write(extractPdfText(target));
}
