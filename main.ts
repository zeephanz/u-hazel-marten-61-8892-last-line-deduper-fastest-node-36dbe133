// Last-line deduper: keep each distinct line once, at its last occurrence,
// in order of last occurrences, byte-exact. Walk backward (first sighting
// from the end = last occurrence), pack new lines in place toward the tail
// of the buffer, skip duplicates. Membership: len 1-2 direct byte table,
// len 3 bitset, len >= 4 open-addressing hash table of packed positions.
import fs from 'node:fs';
const name = fs.readdirSync('/input')[0];
const b = fs.readFileSync('/input/' + name);
const n = b.length;
const outPath = '/output/' + name.slice(0, -3) + '.out';
if (n === 0 || b.indexOf(10) === n - 1) {
  fs.writeFileSync(outPath, b); // empty or single line: already deduped
} else {
  const u = new Uint8Array(b.buffer, b.byteOffset, n);
  const small = new Uint8Array(65792); // len1: byte; len2: 256 + b0*256 + b1
  const bits3 = new Uint8Array(1 << 21); // len3: one bit per 24-bit key
  let cap = 1024;
  while (cap < n / 6) cap <<= 1;
  let mask = cap - 1;
  let table = new Int32Array(cap); // packed dest + 1, 0 = empty
  let count = 0;
  // Double the table, rehashing stored packed lines with the same backward
  // FNV-1a order the main scan uses.
  const grow = (u, old) => {
    const next = new Int32Array(old.length << 1);
    const m = next.length - 1;
    for (let s = 0; s < old.length; s++) {
      const v = old[s];
      if (v === 0) continue;
      const dest = v - 1;
      let e = dest;
      while (u[e] !== 10) e++;
      let h = 0x811c9dc5;
      for (let i = e - 1; i >= dest; i--) h = Math.imul(h ^ u[i], 0x01000193);
      let idx = (h ^ (h >>> 16)) & m;
      while (next[idx] !== 0) idx = (idx + 1) & m;
      next[idx] = v;
    }
    return next;
  };
  let write = n;
  let lineEnd = n;
  while (lineEnd > 0) {
    // Scan to previous LF, hashing line bytes backward on the way.
    let i = lineEnd - 2;
    let h = 0x811c9dc5;
    while (i >= 0) {
      const c = u[i];
      if (c === 10) break;
      h = Math.imul(h ^ c, 0x01000193);
      i--;
    }
    const start = i + 1;
    const len = lineEnd - 1 - start;
    let isNew = false;
    let slot = -1; // table slot to fill for a new len >= 4 line
    if (len >= 1 && len <= 2) {
      const idx = len === 1 ? u[start] : 256 + u[start] * 256 + u[start + 1];
      if (small[idx] === 0) { small[idx] = 1; isNew = true; }
    } else if (len === 3) {
      const key = (u[start] << 16) | (u[start + 1] << 8) | u[start + 2];
      const byteIdx = key >> 3;
      const bit = 1 << (key & 7);
      if ((bits3[byteIdx] & bit) === 0) { bits3[byteIdx] |= bit; isNew = true; }
    } else { // len >= 4 (len 0 cannot occur, but routes here safely)
      let idx = (h ^ (h >>> 16)) & mask;
      for (;;) {
        const v = table[idx];
        if (v === 0) { isNew = true; slot = idx; break; }
        const dest = v - 1;
        let e = dest;
        while (u[e] !== 10) e++;
        if (e - dest === len) {
          let same = true;
          for (let t = 0; t < len; t++) {
            if (u[dest + t] !== u[start + t]) { same = false; break; }
          }
          if (same) break; // duplicate
        }
        idx = (idx + 1) & mask;
      }
      if (isNew) {
        if (count > cap * 0.7) {
          table = grow(u, table);
          cap = table.length;
          mask = cap - 1;
          slot = (h ^ (h >>> 16)) & mask; // known absent: find empty slot
          while (table[slot] !== 0) slot = (slot + 1) & mask;
        }
        count++;
      }
    }
    if (isNew) {
      // Pack line + LF against the tail; dest >= start, so copying
      // backward cannot clobber bytes not yet read.
      const dest = write - (len + 1);
      for (let t = len; t >= 0; t--) u[dest + t] = u[start + t];
      if (slot >= 0) table[slot] = dest + 1;
      write = dest;
    }
    lineEnd = start;
  }
  fs.writeFileSync(outPath, b.subarray(write));
}
