/** Splits an array into pieces so a PostgREST .in() filter's URL never overflows. */
const CHUNK_SIZE = 150;
export function chunk<T>(xs: T[], size = CHUNK_SIZE): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < xs.length; i += size) out.push(xs.slice(i, i + size));
  return out;
}
