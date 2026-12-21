import zopfli from '@gfx/zopfli';
import { createCMapReader } from '../workbench-pdf-cmaps.js';

const worker = 'vendor/pdfjs/pdf.worker.min.mjs';
const main = 'vendor/pdfjs/pdf.min.mjs';
const folder = 'vendor/pdfjs/cmaps/';
// 针对 6.4.299 的映射文件实测。交错放置相似片段，让重复内容落在 DEFLATE 的 32 KiB 窗口内。
const strides = { UniCNS: 4096, UniGB: 20480, UniJIS: 7168, UniKS: 7680, GBK: 20480, other: 24576 };

function interleave(buffers, stride) {
  const blocks = [];
  const max = Math.max(...buffers.map(data => data.length));
  for (let start = 0; start < max; start += stride) {
    for (const data of buffers) if (start < data.length) blocks.push(data.subarray(start, start + stride));
  }
  return Buffer.concat(blocks);
}

export async function packPdfCMaps(entries, hash) {
  // 升级时先复查资源入口、字体回退和 QuickJS 依赖，禁止静默套用旧适配。
  if (hash(entries[worker]) !== '145d2dd3ab0c86151011dba95acfa2d5336e2accd59388ea43dbee0efddaaec6'
    || hash(entries[main]) !== 'bccc24ea711db8e44503629519904a5292d73b9daaa214bbe7cdcc282b0f4259') {
    throw new Error('PDF.js 版本改变，请重新核对 Worker 资源入口和 QuickJS 依赖');
  }
  const code = entries[worker].toString();
  const original = 'fetchBinaryData(`${this.options.cMapUrl}${e}.bcmap`)';
  if (code.split(original).length !== 2 || !/useWorkerFetch:\s*true/.test(entries['workbench-pdf.js'])) {
    throw new Error('PDF.js 字符映射读取入口不匹配');
  }
  const paths = Object.keys(entries).filter(path => path.startsWith(folder) && path.endsWith('.bcmap'));
  if (paths.length !== 168) throw new Error('PDF.js 字符映射清单不完整');
  const groups = [], sources = new Map();
  const families = Object.groupBy(paths, path => Object.keys(strides).find(key => path.startsWith(folder + key)) || 'other');
  for (const [name, inputs] of Object.entries(families)) {
    inputs.sort((a, b) => entries[b].length - entries[a].length);
    const file = folder + name + '.bin', stride = strides[name];
    const sizes = Object.fromEntries(inputs.map(path => [path.slice(folder.length), entries[path].length]));
    const raw = interleave(inputs.map(path => entries[path]), stride);
    entries[file] = Buffer.from(await zopfli.zlibAsync(raw, { numiterations: 8, blocksplittingmax: 25 }));
    groups.push({ file, stride, sizes });
    sources.set(file, inputs);
  }
  const header = '/* OfferRich modification: read losslessly packed CMaps from the local extension. */\n'
    + 'import { createCMapReader } from "../../workbench-pdf-cmaps.js";\n'
    + `const readOfferCMap = createCMapReader(${JSON.stringify(groups)});\n`;
  entries[worker] = Buffer.from(header + code.replace(original, 'readOfferCMap(e + ".bcmap")'));

  // 用发布包的读取器逐一还原，任何一个字节不一致都禁止打包。
  const load = createCMapReader(groups, file => new Response(entries[file]));
  for (const path of paths) {
    if (!entries[path].equals(await load(path.slice(folder.length)))) throw new Error(`PDF 字符映射还原失败：${path}`);
    delete entries[path];
  }
  return sources;
}
