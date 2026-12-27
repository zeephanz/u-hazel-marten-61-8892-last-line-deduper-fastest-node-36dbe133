// Last-Line Deduper: one backward byte walk, exact-compare hash table,
// keep-bitmap, one forward compaction pass. No line is ever decoded, so
// comparison is byte-exact for every UTF-8 line, BOMs included.
const fs = require("node:fs");

const inputDir = process.env.MAKEFUN_INPUT_DIR || "/input";
const outputDir = process.env.MAKEFUN_OUTPUT_DIR || "/output";
const name = fs.readdirSync(inputDir)[0];
const b = fs.readFileSync(inputDir + "/" + name);
const n = b.length;

// Open-addressing table, sized from the file so the load stays low.
// A slot holds ((start + 1) << 4) | min(length, 15); 0 means empty.
// The hash only picks a slot: a candidate is accepted as the same line
// only after every byte compares equal, so hash collisions (including
// lines crafted to collide under common 32-bit hashes) stay correct.
let cap = 16;
while (cap < n / 2) cap *= 2;
const mask = cap - 1;
const shift = 32 - Math.log2(cap);
const table = new Int32Array(cap);
const keep = new Uint8Array(n);
let keptBytes = 0;

// Walk the bytes from the end. Hashing each line's bytes as they pass
// means the first time a line is met is its last occurrence: mark that
// copy to keep, drop every earlier copy. Lines met again probe the
// table and compare byte for byte against the kept copy.
let length = 0;
let hash = 0x811c9dc5 | 0;
for (let i = n - 2; i >= -1; i--) {
  const c = i >= 0 ? b[i] : 10;
  if (c !== 10) {
    length++;
    hash = Math.imul(hash ^ c, 2654435761);
    continue;
  }
  const start = i + 1;
  let slot = (hash ^ (length * 97)) >>> shift;
  for (;;) {
    const v = table[slot];
    if (v === 0) {
      table[slot] = ((start + 1) << 4) | (length < 15 ? length : 15);
      keep[start] = 1;
      keptBytes += length + 1;
      break;
    }
    const otherStart = (v >> 4) - 1;
    const otherLength = v & 15;
    let same = false;
    if (otherLength < 15) {
      if (otherLength === length) {
        same = true;
        for (let j = 0; j < length; j++) {
          if (b[start + j] !== b[otherStart + j]) { same = false; break; }
        }
      }
    } else if (length >= 15) {
      // Both lines are long: compare until the LF that ends either one;
      // a shorter line that is a prefix of the other mismatches at its LF.
      same = true;
      for (let j = 0; ; j++) {
        const a = b[start + j];
        if (a !== b[otherStart + j]) { same = false; break; }
        if (a === 10) break;
      }
    }
    if (same) break;
    slot = (slot + 1) & mask;
  }
  length = 0;
  hash = 0x811c9dc5 | 0;
}

// Compact forward: copy bytes while inside a kept line. If nothing was
// dropped the input buffer is already the answer.
let out;
if (keptBytes === n) {
  out = b;
} else {
  out = Buffer.allocUnsafe(keptBytes);
  let w = 0;
  let copying = keep[0];
  // Branchless: bytes of dropped lines are written over the next kept
  // byte's slot and then overwritten; w only advances inside kept lines.
  for (let i = 0; i < n; i++) {
    const c = b[i];
    out[w] = c;
    w += copying;
    if (c === 10) copying = keep[i + 1];
  }
}
fs.writeFileSync(outputDir + "/" + name.slice(0, -3) + ".out", out);
