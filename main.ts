import { readdirSync, readFileSync, writeFileSync } from "node:fs";

// Last-line deduper: walk the bytes backwards so the first time a line is
// met is its last occurrence. Kept lines are copied into the output buffer
// from its end, so they land in last-occurrence order with no second pass.
// An open-addressing table maps a line hash to the kept line's start; a
// parallel tag byte per slot is read first, so most probes never touch the
// stored line's bytes. Equality is always verified byte for byte, so hash
// collisions (including the seeded 32-bit ones) only cost a comparison.
const dir = process.env.MAKEFUN_INPUT_DIR || "/input";
const name = readdirSync(dir)[0];
const buf = readFileSync(dir + "/" + name);
const n = buf.length;
const outPath = (process.env.MAKEFUN_OUTPUT_DIR || "/output") + "/" + name.slice(0, -3) + ".out";

if (buf.indexOf(10) === n - 1) {
  // A single line is its own answer.
  writeFileSync(outPath, buf);
} else {
  let size = 1024;
  while (size < n / 4) size <<= 1;
  const table = new Int32Array(size);
  const tags = new Uint8Array(size);
  const mask = size - 1;
  const out = Buffer.allocUnsafe(n);
  let wp = n;
  let end = n - 1;
  while (end >= 0) {
    let h = 2166136261;
    let i = end - 1;
    while (i >= 0) {
      const b = buf[i];
      if (b === 10) break;
      h = Math.imul(h ^ b, 16777619);
      i--;
    }
    const start = i + 1;
    const len = end - start;
    h = Math.imul(h ^ len, 2654435761);
    const tag = ((h >>> 24) | 1) & 255;
    h ^= h >>> 16;
    let slot = h & mask;
    for (;;) {
      const t = tags[slot];
      if (t === 0) {
        tags[slot] = tag;
        table[slot] = start + 1;
        wp -= len + 1;
        if (len < 64) {
          for (let j = 0; j <= len; j++) out[wp + j] = buf[start + j];
        } else {
          buf.copy(out, wp, start, end + 1);
        }
        break;
      }
      if (t === tag) {
        const st = table[slot] - 1;
        if (buf[st + len] === 10) {
          let j = 0;
          while (j < len && buf[st + j] === buf[start + j]) j++;
          if (j === len) break;
        }
      }
      slot = (slot + 1) & mask;
    }
    end = i;
  }
  writeFileSync(outPath, out.subarray(wp));
}
