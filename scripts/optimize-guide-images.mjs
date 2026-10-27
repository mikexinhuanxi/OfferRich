import sharp from 'sharp';
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const files = JSON.parse(await readFile(new URL('./release-files.json', import.meta.url), 'utf8'));
const hash = data => createHash('sha256').update(data).digest('hex');
const images = [];
for (const output of files.filter(name => name.startsWith('assets/feishu-guide/') && name.endsWith('.webp'))) {
  const source = output.replace(/\.webp$/, '.jpg');
  const input = await readFile(path.join(root, source));
  // 已脱敏的 JPEG 是唯一输入；保持像素尺寸，不裁剪、不重画，也不复制元数据。
  const encoded = await sharp(input).webp({ quality: 95, effort: 6 }).toBuffer();
  const before = await sharp(input).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const after = await sharp(encoded).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  if (JSON.stringify(before.info) !== JSON.stringify(after.info)) throw new Error(`图片尺寸改变：${source}`);
  let squaredError = 0;
  for (let i = 0; i < before.data.length; i++) squaredError += (before.data[i] - after.data[i]) ** 2;
  const psnr = 10 * Math.log10(255 ** 2 / (squaredError / before.data.length));
  if (psnr < 40 || encoded.length >= input.length) throw new Error(`图片质量或体积未达标：${source}`);
  const metadata = await sharp(encoded).metadata();
  if (metadata.exif || metadata.xmp || metadata.iptc || metadata.icc) throw new Error(`图片含元数据：${output}`);
  await writeFile(path.join(root, output), encoded);
  images.push({ source, output, width: metadata.width, height: metadata.height, sourceBytes: input.length,
    outputBytes: encoded.length, psnrDb: Number(psnr.toFixed(2)), sourceSha256: hash(input), outputSha256: hash(encoded) });
}
const report = { encoder: 'sharp', version: sharp.versions.sharp, format: 'webp', quality: 95, effort: 6,
  resized: false, images, sourceBytes: images.reduce((n, i) => n + i.sourceBytes, 0), outputBytes: images.reduce((n, i) => n + i.outputBytes, 0) };
await writeFile(new URL('./guide-image-report.json', import.meta.url), `${JSON.stringify(report, null, 2)}\n`);
console.log(`教程图片：${images.length} 张，${report.sourceBytes} → ${report.outputBytes} 字节；最小 PSNR ${Math.min(...images.map(i => i.psnrDb))} dB。`);
