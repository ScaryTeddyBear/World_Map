// bar-art.mjs - size bar.png so its solid part fills the button bar; soft shadows spill outside it.
let cached = null;

/** Bounding box of pixels at least this opaque: a drop shadow is fainter than the bar itself. */
export function solidBox(rgba, width, height, min = 200) {
  let x0 = width, y0 = height, x1 = 0, y1 = 0;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    if (rgba[(y * width + x) * 4 + 3] < min) continue;
    if (x < x0) x0 = x;
    if (x >= x1) x1 = x + 1;
    if (y < y0) y0 = y;
    if (y >= y1) y1 = y + 1;
  }
  return x1 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : { x: 0, y: 0, w: width, h: height };
}

function measure(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement("canvas");
      c.width = img.naturalWidth; c.height = img.naturalHeight;
      const g = c.getContext("2d", { willReadFrequently: true });
      g.drawImage(img, 0, 0);
      const box = solidBox(g.getImageData(0, 0, c.width, c.height).data, c.width, c.height);
      const pct = (v) => `${(v * 100).toFixed(3)}%`;
      resolve({
        "--bar-w": pct(c.width / box.w), "--bar-h": pct(c.height / box.h),
        "--bar-x": pct(-box.x / box.w), "--bar-y": pct(-box.y / box.h),
      });
    };
    img.onerror = () => reject(new Error(`could not load ${src}`));
    img.src = src;
  });
}

export async function fitBarArt(root) {
  cached ??= measure("modules/blank-world/assets/bar.png");
  try {
    for (const [k, v] of Object.entries(await cached)) root.style.setProperty(k, v);
  } catch (err) {
    console.warn("blank-world |", err.message);
  }
}
