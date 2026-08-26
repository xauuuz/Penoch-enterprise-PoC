/**
 * Dependency-free MATLAB Level-5 (.mat) reader for the NASA Milling dataset.
 * Supports what mill.mat actually uses: compressed elements (zlib),
 * structs, cell arrays, char arrays and numeric matrices.
 * Deterministic: pure function of input bytes. OUTSIDE the PENOCH core.
 */
import { inflateSync } from 'node:zlib';
import { readFileSync } from 'node:fs';

export type MatValue = number | string | null | MatValue[] | MatStruct;
export interface MatStruct { readonly [field: string]: MatValue }

const miUINT16 = 4, miINT32 = 5, miSINGLE = 7, miDOUBLE = 9,
      miMATRIX = 14, miCOMPRESSED = 15;

interface Tag { readonly type: number; readonly size: number; readonly start: number }

function readTag(view: DataView, pos: number, end: number): Tag {
  if (pos + 8 > end) throw new Error('matfile: truncated tag');
  const word0 = view.getUint32(pos, true);
  const small = word0 >>> 16;
  if (small !== 0) return { type: word0 & 0xffff, size: small, start: pos + 4 };
  return { type: word0, size: view.getUint32(pos + 4, true), start: pos + 8 };
}

const WIDTH: Record<number, number> = { 1:1, 2:1, 3:2, 4:2, 5:4, 6:4, 7:4, 9:8, 12:8, 13:8 };

function readNumbers(view: DataView, t: Tag): number[] {
  const w = WIDTH[t.type];
  if (!w) throw new Error(`matfile: unsupported numeric type ${t.type}`);
  const rd = (o: number): number => {
    switch (t.type) {
      case 1: return view.getInt8(o);
      case 2: return view.getUint8(o);
      case 3: return view.getInt16(o, true);
      case 4: return view.getUint16(o, true);
      case 5: return view.getInt32(o, true);
      case 6: return view.getUint32(o, true);
      case 7: return view.getFloat32(o, true);
      case 9: return view.getFloat64(o, true);
      case 12: return Number(view.getBigInt64(o, true));
      default: return Number(view.getBigUint64(o, true));
    }
  };
  const n = Math.floor(t.size / w);
  const out: number[] = new Array(n);
  for (let i = 0; i < n; i++) out[i] = rd(t.start + i * w);
  return out;
}

function readString(view: DataView, t: Tag): string {
  let s = '';
  if (t.type === miUINT16) {
    for (let i = 0; i < t.size; i += 2) s += String.fromCharCode(view.getUint16(t.start + i, true));
  } else {
    for (let i = 0; i < t.size; i++) s += String.fromCharCode(view.getUint8(t.start + i));
  }
  return s.replace(/\u0000+$/g, '');
}

function align(p: number): number {
  const pad = p % 8;
  return pad ? p + 8 - pad : p;
}

/** Parse one matrix whose tag starts at `pos`; returns value + next position. */
function parseMatrix(view: DataView, pos: number, bufEnd: number): { value: MatValue; next: number } {
  const outer = readTag(view, pos, bufEnd);
  const end = outer.start + outer.size;
  let p = outer.start;
  const sub = (): Tag => {
    const t = readTag(view, p, end);
    p = align(t.start + t.size);
    return t;
  };
  const take = (): Tag => readTag(view, p, end);

  const flags = sub();
  // Array flags: FIRST word holds the class in its low byte (second = nzmax).
  const cls = view.getUint32(flags.start, true) & 0xff;
  const dims = readNumbers(view, sub());
  const prod = dims.reduce((a, b) => a * b, 1);
  const nameTag = sub();
  const name = readString(view, nameTag);

  let value: MatValue = null;
  switch (cls) {
    case 1: { // cell
      const cells: MatValue[] = [];
      for (let i = 0; i < prod; i++) {
        const r = parseMatrix(view, p, bufEnd);
        cells.push(r.value);
        p = r.next;
      }
      value = cells.length === 1 ? cells[0] : cells;
      break;
    }
    case 2: { // struct
      const flen = readNumbers(view, sub())[0];
      const fieldsRaw = readString(view, sub());
      const fields: string[] = [];
      for (let i = 0; i < fieldsRaw.length; i += flen) {
        fields.push(fieldsRaw.slice(i, i + flen).replace(/\u0000[\s\S]*$/, '').trim());
      }
      const elements: MatStruct[] = [];
      for (let i = 0; i < prod; i++) {
        const obj: Record<string, MatValue> = {};
        for (const f of fields) {
          const r = parseMatrix(view, p, bufEnd);
          obj[f] = r.value;
          p = r.next;
        }
        elements.push(obj);
      }
      value = prod === 1 ? elements[0] : elements;
      break;
    }
    case 4: { // char
      value = readString(view, take());
      break;
    }
    default: { // numeric (class 6=double, 7=single, 8..13 int types)
      if (cls === 5) throw new Error(`matfile: sparse matrices unsupported ('${name}')`);
      const t = sub();
      const arr = readNumbers(view, t);
      value = prod === 1 ? arr[0] : arr;
      break;
    }
  }

  return { value, next: Math.max(end, p) };
}

function collectVariables(view: DataView, start: number, end: number): MatStruct {
  const out: Record<string, MatValue> = {};
  let pos = start;
  while (pos < end - 7) {
    const tag = readTag(view, pos, end);
    if (tag.size === 0) break;
    if (tag.type === miCOMPRESSED) {
      const payload = new Uint8Array(
        view.buffer,
        view.byteOffset + tag.start,
        tag.size
      );
      const inflated = inflateSync(payload);
      const inner = new DataView(inflated.buffer, inflated.byteOffset, inflated.byteLength);
      Object.assign(out, collectVariables(inner, 0, inner.byteLength));
      pos = tag.start + tag.size;
    } else if (tag.type === miMATRIX) {
      const nm = nameAt(view, pos);
      const r = parseMatrix(view, pos, end);
      out[nm] = r.value;
      pos = r.next;
    } else {
      pos = tag.start + tag.size;
    }
  }
  return out;
}

function nameAt(view: DataView, pos: number): string {
  const outer = readTag(view, pos, Number.MAX_SAFE_INTEGER);
  const end = outer.start + outer.size;
  let p = outer.start;
  for (let k = 0; k < 2; k++) {
    const t = readTag(view, p, end);
    p = align(t.start + t.size);
  }
  const nt = readTag(view, p, end);
  let s = '';
  for (let i = 0; i < nt.size; i++) s += String.fromCharCode(view.getUint8(nt.start + i));
  return s.replace(/\u0000+$/g, '');
}

/** Load a .mat file and return its top-level variables as plain JS structures. */
export function loadMatFile(path: string): MatStruct {
  const buf = readFileSync(path);
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  return collectVariables(view, 128, buf.length);
}

