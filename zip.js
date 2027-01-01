/* ملف zip بسيط (من غير ضغط) للنسخة اللي على الجهاز */
const table = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const crc = b => { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = table[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
const rec = (sizes, values) => { const b = new Uint8Array(sizes.reduce((a, n) => a + n, 0)), v = new DataView(b.buffer); let at = 0; sizes.forEach((n, i) => { if (n === 2) v.setUint16(at, values[i], true); else v.setUint32(at, values[i], true); at += n; }); return b; };

/* files: [{ name, data: Uint8Array }] */
export function makeZip(files) {
  const parts = [], central = []; let offset = 0;
  for (const f of files) {
    const name = new TextEncoder().encode(f.name), sum = crc(f.data), size = f.data.length;
    const head = rec([4, 2, 2, 2, 2, 2, 4, 4, 4, 2, 2], [0x04034b50, 20, 0x0800, 0, 0, 0x21, sum, size, size, name.length, 0]);
    parts.push(head, name, f.data);
    central.push(rec([4, 2, 2, 2, 2, 2, 2, 4, 4, 4, 2, 2, 2, 2, 2, 4, 4], [0x02014b50, 20, 20, 0x0800, 0, 0, 0x21, sum, size, size, name.length, 0, 0, 0, 0, 0, offset]), name);
    offset += head.length + name.length + size;
  }
  const length = central.reduce((t, b) => t + b.length, 0);
  return new Blob([...parts, ...central, rec([4, 2, 2, 2, 2, 4, 4, 2], [0x06054b50, 0, 0, files.length, files.length, length, offset, 0])], { type: 'application/zip' });
}
export async function readZip(blob) {
  const b = new Uint8Array(await blob.arrayBuffer()), v = new DataView(b.buffer), out = new Map();
  let end = b.length - 22;
  while (end >= 0 && v.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error('ملف zip مش سليم.');
  let at = v.getUint32(end + 16, true);
  for (let i = 0, n = v.getUint16(end + 10, true); i < n; i++) {
    const method = v.getUint16(at + 10, true), size = v.getUint32(at + 20, true), nameLen = v.getUint16(at + 28, true), local = v.getUint32(at + 42, true);
    const name = new TextDecoder().decode(b.subarray(at + 46, at + 46 + nameLen));
    const start = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
    let data = b.subarray(start, start + size);
    /* لو اتفك واتضغط تاني على الجهاز */
    if (method === 8) data = new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
    out.set(name, data);
    at += 46 + nameLen + v.getUint16(at + 30, true) + v.getUint16(at + 32, true);
  }
  return out;
}
