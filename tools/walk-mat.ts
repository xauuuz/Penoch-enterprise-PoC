/** Debug v2: recursively print the sub-element tree of the top-level matrices. */
import { readFileSync } from 'node:fs';

const buf = readFileSync('DATA_TEST2/mill.mat');
const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);

interface T { type: number; size: number; start: number }
function tag(pos: number): T {
  const w0 = view.getUint32(pos, true);
  const small = w0 >>> 16;
  if (small !== 0) return { type: w0 & 0xffff, size: small, start: pos + 4 };
  return { type: w0, size: view.getUint32(pos + 4, true), start: pos + 8 };
}
function align(p: number): number { const r = p % 8; return r ? p + 8 - r : p; }
function ascii(start: number, len: number): string {
  let s = '';
  for (let i = 0; i < Math.min(len, 44); i++) {
    const c = view.getUint8(start + i);
    s += c >= 32 && c < 127 ? String.fromCharCode(c) : '.';
  }
  return JSON.stringify(s);
}

let budget = 400;

function walkMatrix(start: number, end: number, indent: string): void {
  if (budget-- <= 0) { console.log(indent + '...(budget exhausted)'); return; }
  const flags = tag(start);
  const cls = view.getUint32(flags.start + 4, true) & 0xff;
  let p = align(flags.start + flags.size);
  const dimsT = tag(p);
  const ndims = dimsT.size / 4;
  const dims: number[] = [];
  for (let i = 0; i < ndims; i++) dims.push(view.getInt32(dimsT.start + i * 4, true));
  p = align(dimsT.start + dimsT.size);
  const nameT = tag(p);
  const nm = ascii(nameT.start, nameT.size);
  p = align(nameT.start + nameT.size);
  console.log(`${indent}MATRIX class=${cls} dims=[${dims.join('x')}] name=${nm}`);
  switch (cls) {
    case 1: {
      const prod = dims.reduce((a, b) => a * b, 1);
      for (let i = 0; i < prod; i++) {
        const t = tag(p);
        if (t.type === 14) walkMatrix(t.start, t.start + t.size, indent + '   ');
        else console.log(`${indent}   cell[${i}] type=${t.type} size=${t.size} '${ascii(t.start, Math.min(t.size, 24))}'`);
        p = align(t.start + t.size);
      }
      break;
    }
    case 2: {
      const flenT = tag(p);
      const flen = view.getInt32(flenT.start, true);
      p = align(flenT.start + flenT.size);
      const namesT = tag(p);
      let namesRaw = '';
      for (let i = 0; i < namesT.size; i++) namesRaw += String.fromCharCode(view.getUint8(namesT.start + i));
      const fields: string[] = [];
      for (let i = 0; i < namesRaw.length; i += flen) fields.push(namesRaw.slice(i, i + flen).replace(/\0[\s\S]*$/, '').trim());
      p = align(namesT.start + namesT.size);
      console.log(`${indent} fields(${fields.length}): ${fields.join(',')}`);
      const prod = dims.reduce((a, b) => a * b, 1);
      for (let e = 0; e < prod; e++) {
        for (const f of fields) {
          const t = tag(p);
          if (t.type === 14) walkMatrix(t.start, t.start + t.size, `${indent}   .${f}[${e}]`);
          else console.log(`${indent}   .${f}[${e}] type=${t.type} size=${t.size} '${ascii(t.start, Math.min(t.size, 20))}'`);
          p = align(t.start + t.size);
          if (budget <= 0) return;
        }
      }
      break;
    }
    case 4: {
      const t = tag(p);
      console.log(`${indent} char data='${ascii(t.start, t.size)}'`);
      break;
    }
    default: {
      const t = tag(p);
      const elems = dims.reduce((a, b) => a * b, 1) || 1;
      const w = t.size / elems;
      const vals: string[] = [];
      const n = Math.min(elems, 6);
      for (let i = 0; i < n; i++) {
        vals.push(String(cls === 6 ? view.getFloat64(t.start + i * 8, true) : cls >= 12 ? view.getInt32(t.start + i * 4, true) : view.getInt32(t.start + i * w, true)));
      }
      console.log(`${indent} numeric width=${w} first=[${vals.join(', ')}...]`);
    }
  }
}

let pos = 128;
while (pos < buf.length - 7) {
  const t = tag(pos);
  console.log(`\nTOP @${pos} type=${t.type} size=${t.size}`);
  if (t.type === 15) throw new Error('unexpected compressed top element');
  if (t.type === 14) walkMatrix(t.start, t.start + t.size, '  ');
  pos = t.start + t.size;
}
console.log('\nwalk complete');
