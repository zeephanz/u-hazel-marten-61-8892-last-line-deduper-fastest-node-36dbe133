// Last-Line Deduper: keep each distinct line once, at its last occurrence,
// in the order of those last occurrences. Byte-exact: a line ends at LF
// only; nothing is trimmed, decoded, or case-folded.
//
// Walk the file backwards line by line. An open-addressing table in typed
// arrays (keeper offset + FNV-1a hash per slot) remembers every distinct
// line met so far, which is exactly the lines whose last occurrence lies
// in the part already walked. A line met for the first time on this walk
// is a keeper and is compacted in place into the tail of the same buffer,
// so the answer is one contiguous slice at the end. The table stores each
// keeper's tail offset, which later copies never overwrite, and every
// hash hit is verified against all the line's bytes plus its terminating
// LF, so a hash collision can never merge two different lines. If the
// table ever fills past 80% the run restarts with a table four times
// larger, so distinct-heavy inputs stay fast instead of probing forever.
import { readFileSync, writeFileSync, readdirSync } from "node:fs";
const inDir = process.env.MAKEFUN_INPUT_DIR || "/input";
const outDir = process.env.MAKEFUN_OUTPUT_DIR || "/output";
const name = readdirSync(inDir)[0];
const outPath = outDir + "/" + name.replace(/\.in$/, ".out");
let buf = readFileSync(inDir + "/" + name);
if (buf.length === 0) {
  writeFileSync(outPath, buf);
} else {
  if (buf[buf.length - 1] !== 10) buf = Buffer.concat([buf, Buffer.from([10])]);
  const n = buf.length;
  let cap = 1024;
  while (cap < n / 8 && cap < 4194304) cap <<= 1;
  for (;;) {
    try {
      const w = dedup(buf, cap);
      writeFileSync(outPath, buf.subarray(w));
      break;
    } catch (e) {
      if (e !== "grow") throw e;
      cap <<= 2;
      buf = readFileSync(inDir + "/" + name);
      if (buf[buf.length - 1] !== 10) buf = Buffer.concat([buf, Buffer.from([10])]);
    }
  }
}
function dedup(buf, cap) {
  const n = buf.length;
  const mask = cap - 1;
  const growAt = (cap * 0.8) | 0;
  const offs = new Int32Array(cap).fill(-1);
  const hashes = new Uint32Array(cap);
  let count = 0;
  let w = n;
  let end = n - 1;
  while (end >= 0) {
    let nl = end - 1;
    while (nl >= 0 && buf[nl] !== 10) nl--;
    const s = nl + 1;
    const len = end - s;
    let h = 2166136261 ^ len;
    for (let i = s; i < end; i++) { h ^= buf[i]; h = Math.imul(h, 16777619); }
    h >>>= 0;
    let idx = h & mask;
    let found = false;
    for (;;) {
      const o = offs[idx];
      if (o === -1) break;
      if (hashes[idx] === h && buf[o + len] === 10) {
        let eq = true;
        for (let i = 0; i < len; i++) if (buf[o + i] !== buf[s + i]) { eq = false; break; }
        if (eq) { found = true; break; }
      }
      idx = (idx + 1) & mask;
    }
    if (!found) {
      if (count >= growAt) throw "grow";
      count++;
      w -= len + 1;
      for (let i = len; i >= 0; i--) buf[w + i] = buf[s + i];
      offs[idx] = w;
      hashes[idx] = h;
    }
    end = nl;
  }
  return w;
}
