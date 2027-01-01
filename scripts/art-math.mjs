// art-math.mjs - pure code: placement on 200 mi squares, a streaming PNG reader and the tile pyramid.
export const PX_PER_MILE_ART = 100;
export const SQUARE_MILES = 200;
export const TILE = 512;

/** Where the image centre goes (fraction of the square) and how wide that slot is (miles). */
export const ANCHORS = {
  center: { label: "Centre", fx: 0.5, fy: 0.5, miles: 200 },
  topLeft: { label: "Top left", fx: 0.25, fy: 0.25, miles: 100 },
  topRight: { label: "Top right", fx: 0.75, fy: 0.25, miles: 100 },
  bottomLeft: { label: "Bottom left", fx: 0.25, fy: 0.75, miles: 100 },
  bottomRight: { label: "Bottom right", fx: 0.75, fy: 0.75, miles: 100 },
};

/** Centre the image on a slot of square (i,j). Returns the crop (source px), top-left corner (miles) and px per mile. */
export function placeOnSquare(i, j, width, height, trim, stretch, anchor = "center") {
  const { fx, fy, miles } = ANCHORS[anchor];
  const max = miles * PX_PER_MILE_ART;
  const w = stretch || !trim ? width : Math.min(width, max);
  const h = stretch || !trim ? height : Math.min(height, max);
  const ppmX = stretch ? width / miles : PX_PER_MILE_ART, ppmY = stretch ? height / miles : PX_PER_MILE_ART;
  return {
    crop: { x: Math.floor((width - w) / 2), y: Math.floor((height - h) / 2), w, h },
    ppmX, ppmY,
    x: (i + fx) * SQUARE_MILES - w / ppmX / 2,
    y: (j + fy) * SQUARE_MILES - h / ppmY / 2,
  };
}

const ascii = (b, a, n) => String.fromCharCode(...b.subarray(a, a + n));
const bytes = async (blob, a, b) => new Uint8Array(await blob.slice(a, b).arrayBuffer());

export async function pngHeader(blob) {
  const h = await bytes(blob, 0, 33);
  if (h.length < 33 || ascii(h, 1, 3) !== "PNG") throw new Error("That file is not a PNG.");
  const v = new DataView(h.buffer);
  const [depth, color, , , interlace] = h.subarray(24, 29);
  if (depth !== 8 || (color !== 2 && color !== 6) || interlace) {
    throw new Error("The PNG must be 8-bit RGB or RGBA and not interlaced.");
  }
  return { width: v.getUint32(16), height: v.getUint32(20), channels: color === 6 ? 4 : 3 };
}

/** The compressed image data (all IDAT chunks) as a stream, 1 MB at a time. */
function idatStream(blob) {
  let off = 8, left = 0;
  return new ReadableStream({
    async pull(ctl) {
      while (!left) {
        const head = await bytes(blob, off, off + 8);
        if (head.length < 8) return ctl.close();
        const len = new DataView(head.buffer).getUint32(0), type = ascii(head, 4, 4);
        off += 8;
        if (type === "IEND") return ctl.close();
        if (type === "IDAT" && len) left = len;
        else off += len + 4;
      }
      const n = Math.min(left, 1 << 20);
      ctl.enqueue(await bytes(blob, off, off + n));
      off += n; left -= n;
      if (!left) off += 4; // CRC
    },
  });
}

/** Call onRow(rgba, y) for every row, top to bottom. The buffer is reused between calls. */
export async function readPngRows(blob, onRow) {
  const { width, height, channels: c } = await pngHeader(blob);
  const stride = width * c;
  let cur = new Uint8Array(stride), prev = new Uint8Array(stride);
  const rgba = new Uint8Array(width * 4);
  const reader = idatStream(blob).pipeThrough(new DecompressionStream("deflate")).getReader();
  let chunk = new Uint8Array(0), at = 0, filter = -1, filled = 0, y = 0;
  while (y < height) {
    if (at >= chunk.length) {
      const { value, done } = await reader.read();
      if (done) throw new Error("The PNG ended early. Export it again.");
      chunk = value; at = 0;
    }
    if (filter < 0) { filter = chunk[at++]; continue; }
    const n = Math.min(stride - filled, chunk.length - at);
    cur.set(chunk.subarray(at, at + n), filled);
    at += n; filled += n;
    if (filled < stride) continue;
    unfilter(filter, cur, prev, c);
    if (c === 4) rgba.set(cur);
    else for (let p = 0, q = 0; p < stride; p += 3, q += 4) {
      rgba[q] = cur[p]; rgba[q + 1] = cur[p + 1]; rgba[q + 2] = cur[p + 2]; rgba[q + 3] = 255;
    }
    await onRow(rgba, y++);
    [cur, prev] = [prev, cur];
    filter = -1; filled = 0;
  }
}

function unfilter(type, row, up, c) {
  const n = row.length;
  if (type === 1) for (let i = c; i < n; i++) row[i] += row[i - c];
  else if (type === 2) for (let i = 0; i < n; i++) row[i] += up[i];
  else if (type === 3) for (let i = 0; i < n; i++) row[i] += ((i >= c ? row[i - c] : 0) + up[i]) >> 1;
  else if (type === 4) for (let i = 0; i < n; i++) {
    const a = i >= c ? row[i - c] : 0, b = up[i], d = i >= c ? up[i - c] : 0;
    const pa = Math.abs(b - d), pb = Math.abs(a - d), pc = Math.abs(a + b - 2 * d);
    row[i] += pa <= pb && pa <= pc ? a : pb <= pc ? b : d;
  }
}

/** Average two rows into a half-width row (colour weighted by alpha). */
export function halveRows(a, b, width) {
  const out = new Uint8Array(Math.ceil(width / 2) * 4);
  for (let x = 0, o = 0; x < width; x += 2, o += 4) {
    const l = x * 4, r = Math.min(x + 1, width - 1) * 4;
    const al = a[l + 3], ar = a[r + 3], bl = b[l + 3], br = b[r + 3], sum = al + ar + bl + br;
    if (!sum) continue;
    for (let k = 0; k < 3; k++) out[o + k] = (a[l + k] * al + a[r + k] * ar + b[l + k] * bl + b[r + k] * br) / sum + 0.5;
    out[o + 3] = (sum + 2) >> 2;
  }
  return out;
}

/** Feed rows in; emit(z, tx, ty, rgba, w, h) is called for each tile of every level that isn't fully clear. */
export class Pyramid {
  constructor(width, height, emit) {
    this.emit = emit;
    this.levels = [];
    for (let w = width, h = height; ; w = Math.ceil(w / 2), h = Math.ceil(h / 2)) {
      this.levels.push({ w, h, strip: new Uint8Array(w * Math.min(TILE, h) * 4), y: 0, held: null });
      if (w <= TILE && h <= TILE) break;
    }
  }

  async push(row, z = 0) {
    const L = this.levels[z];
    const inStrip = L.y % TILE;
    L.strip.set(row.subarray(0, L.w * 4), inStrip * L.w * 4);
    L.y++;
    const last = L.y === L.h;
    if (inStrip === TILE - 1 || last) await this.#flush(z, inStrip + 1);
    if (z + 1 >= this.levels.length) return;
    if (L.held) { const a = L.held; L.held = null; await this.push(halveRows(a, row, L.w), z + 1); }
    else if (last) await this.push(halveRows(row, row, L.w), z + 1);
    else L.held = row.slice(0, L.w * 4);
  }

  async #flush(z, rows) {
    const L = this.levels[z];
    const ty = Math.floor((L.y - 1) / TILE);
    for (let tx = 0; tx * TILE < L.w; tx++) {
      const w = Math.min(TILE, L.w - tx * TILE);
      const data = new Uint8ClampedArray(w * rows * 4);
      for (let r = 0; r < rows; r++) {
        const from = (r * L.w + tx * TILE) * 4;
        data.set(L.strip.subarray(from, from + w * 4), r * w * 4);
      }
      let seen = false;
      for (let i = 3; i < data.length; i += 4) if (data[i]) { seen = true; break; }
      if (seen) await this.emit(z, tx, ty, data, w, rows);
    }
  }
}
