# Last-Line Deduper

Backward byte walk with a tagged open-addressing hash table: the first
meeting of a line from the end is its last occurrence, kept lines are copied
into the output from its end, and equality is verified byte for byte.
Run with Node 22: `node main.ts` reads the one file in `/input` and writes
the deduplicated text to `/output`.
