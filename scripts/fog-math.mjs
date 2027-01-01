// fog-math.mjs - revealed-hex storage and reveal shapes, as pure functions (no Foundry).
// Cells are Foundry grid offsets { i, j } (i = row, j = column). They are stored in 64 x 64 chunks as bit sets.
export const CHUNK = 64;
const BYTES = (CHUNK * CHUNK) / 8; // 512 bytes per chunk

const mod = (n, m) => ((n % m) + m) % m;
export const chunkKey = (ci, cj) => `${ci}_${cj}`;
const parseKey = (key) => key.split("_").map(Number);

export function bytesToBase64(bytes) {
  let s = "";
  for (let k = 0; k < bytes.length; k += 0x8000) s += String.fromCharCode(...bytes.subarray(k, k + 0x8000));
  return btoa(s);
}

export function base64ToBytes(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let k = 0; k < bin.length; k++) out[k] = bin.charCodeAt(k);
  return out;
}

export class FogStore {
  constructor() { this.chunks = new Map(); }

  /** Rebuild from saved data: { "ci_cj": base64 }. Bad entries are ignored. */
  static fromFlags(obj) {
    const store = new FogStore();
    for (const [key, b64] of Object.entries(obj ?? {})) {
      try {
        const bytes = base64ToBytes(b64);
        if (bytes.length === BYTES && key.split("_").length === 2) store.chunks.set(key, bytes);
      } catch { /* skip */ }
    }
    return store;
  }

  #locate(i, j) {
    const ci = Math.floor(i / CHUNK), cj = Math.floor(j / CHUNK);
    const bit = mod(i, CHUNK) * CHUNK + mod(j, CHUNK);
    return { key: chunkKey(ci, cj), byte: bit >> 3, mask: 1 << (bit & 7) };
  }

  has(i, j) {
    const { key, byte, mask } = this.#locate(i, j);
    const c = this.chunks.get(key);
    return !!c && (c[byte] & mask) !== 0;
  }

  /** Reveal one cell. Returns true if it was newly revealed. */
  add(i, j) {
    const { key, byte, mask } = this.#locate(i, j);
    let c = this.chunks.get(key);
    if (!c) { c = new Uint8Array(BYTES); this.chunks.set(key, c); }
    if (c[byte] & mask) return false;
    c[byte] |= mask;
    return true;
  }

  /** Reveal many cells. Returns the set of chunk keys that changed. */
  addMany(cells) {
    const changed = new Set();
    for (const { i, j } of cells) if (this.add(i, j)) changed.add(this.#locate(i, j).key);
    return changed;
  }

  serializeChunk(key) { return bytesToBase64(this.chunks.get(key)); }

  get count() {
    let n = 0;
    for (const c of this.chunks.values()) for (const b of c) { let v = b; while (v) { n += v & 1; v >>= 1; } }
    return n;
  }

  *cells() {
    for (const [key, c] of this.chunks) {
      const [ci, cj] = parseKey(key);
      for (let byte = 0; byte < c.length; byte++) {
        const v = c[byte];
        if (!v) continue;
        for (let b = 0; b < 8; b++) {
          if (!(v & (1 << b))) continue;
          const bit = byte * 8 + b;
          yield { i: ci * CHUNK + Math.floor(bit / CHUNK), j: cj * CHUNK + (bit % CHUNK) };
        }
      }
    }
  }
}

/** Every cell within `radius` steps of `center` (center included). `neighbors(cell)` returns adjacent cells. */
export function cellsWithin(center, radius, neighbors) {
  const key = (c) => `${c.i},${c.j}`;
  const seen = new Map([[key(center), { i: center.i, j: center.j }]]);
  let frontier = [center];
  for (let r = 0; r < radius; r++) {
    const next = [];
    for (const c of frontier) {
      for (const n of neighbors(c)) {
        const k = key(n);
        if (!seen.has(k)) { const cell = { i: n.i, j: n.j }; seen.set(k, cell); next.push(cell); }
      }
    }
    frontier = next;
  }
  return [...seen.values()];
}

/** Each hex along a route plus the hexes next to it. */
export function revealPath(offsets, neighbors) {
  const out = new Map();
  for (const o of offsets) for (const c of cellsWithin(o, 1, neighbors)) out.set(`${c.i},${c.j}`, c);
  return [...out.values()];
}
