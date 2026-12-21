(() => {
// Decode only supplied image pixels; never fetch QR destinations.
function linkFor(value) {
  if (typeof value !== 'string' || !/^https?:\/\//i.test(value.trim()) || /[\u0000-\u0020\u007f]/.test(value.trim())) return null;
  try {
    const url = new URL(value.trim());
    return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password ? url.href : null;
  } catch { return null; }
}
function scanPixels(data, width, height, decode = globalThis.jsQR) {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 || width * height > 5000000 || data.length !== width * height * 4) throw new Error('图片尺寸无效或过大，请缩小图片后重新拖入。');
  const pixels = new Uint8ClampedArray(data);
  const results = new Set();
  const regions = [{ x: 0, y: 0, w: width, h: height }];
  // Multiple aligned codes can confuse a single-code locator. Overlapping tiles
  // let it locate each code independently without cutting every quiet zone.
  const grids = [[2, 1], [1, 2], [2, 2], [3, 1], [1, 3], [3, 3]];
  // 长条图中四码并排时，原有三等分可能切断定位点。追加四等分，仍服从总尝试上限。
  if (width > 3 * height) grids.push([4, 1]);
  if (height > 3 * width) grids.push([1, 4]);
  for (const [cols, rows] of grids) {
    for (let row = 0; row < rows; row++) for (let col = 0; col < cols; col++) {
      const pad = 24;
      const x = Math.max(0, Math.floor(col * width / cols) - pad);
      const y = Math.max(0, Math.floor(row * height / rows) - pad);
      const right = Math.min(width, Math.ceil((col + 1) * width / cols) + pad);
      const bottom = Math.min(height, Math.ceil((row + 1) * height / rows) + pad);
      if (right - x >= 64 && bottom - y >= 64) regions.push({ x, y, w: right - x, h: bottom - y });
    }
  }
  let found = 0, attempts = 0;
  while (regions.length && found < 12 && attempts < 40) {
    const region = regions.shift();
    const tile = new Uint8ClampedArray(region.w * region.h * 4);
    for (let y = 0; y < region.h; y++) tile.set(pixels.subarray(((region.y + y) * width + region.x) * 4, ((region.y + y) * width + region.x + region.w) * 4), y * region.w * 4);
    attempts++;
    const code = decode(tile, region.w, region.h, { inversionAttempts: 'attemptBoth' });
    if (!code) continue;
    found++;
    if (code.data) results.add(code.data);
    const points = ['topLeftCorner', 'topRightCorner', 'bottomLeftCorner', 'bottomRightCorner'].map(key => code.location?.[key]);
    if (points.some(p => !p || !Number.isFinite(p.x) || !Number.isFinite(p.y))) continue;
    const left = Math.max(0, region.x + Math.floor(Math.min(...points.map(p => p.x))));
    const right = Math.min(width, region.x + Math.ceil(Math.max(...points.map(p => p.x))));
    const top = Math.max(0, region.y + Math.floor(Math.min(...points.map(p => p.y))));
    const bottom = Math.min(height, region.y + Math.ceil(Math.max(...points.map(p => p.y))));
    if (right <= left || bottom <= top) continue;
    for (let y = top; y < bottom; y++) pixels.fill(255, (y * width + left) * 4, (y * width + right) * 4);
    regions.unshift(region);
  }
  return { values: [...results], limited: found === 12 || attempts === 40 };
}
globalThis.OfferQr = Object.freeze({ linkFor, scanPixels });
})();
