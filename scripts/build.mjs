import { readFile, writeFile, mkdir, mkdtemp, rm, rename, lstat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { transform } from 'esbuild';
import { Zip, ZipPassThrough, unzipSync } from 'fflate';
import zopfli from '@gfx/zopfli';
import { packPdfCMaps } from './pack-pdf-cmaps.mjs';

export const root = fileURLToPath(new URL('../', import.meta.url));
export const sha256 = data => createHash('sha256').update(data).digest('hex');
export const releaseFiles = JSON.parse(await readFile(new URL('./release-files.json', import.meta.url), 'utf8'));
const stamp = new Date(2000, 0, 1);
// 只允许这份已核对的结构导出件。替换模板须重新检查记录、自动化和来源信息。
const jobTemplate = 'assets/feishu-guide/offerrich-job.base';
const jobTemplateSha256 = '1a471149fb78721735a2cc82a81a1c23caa50eb3299e14a624e4881534b77701';
// 只放行已核对来源的站点图标，避免同名图片或个人截图混入安装包。
const platformLogoHashes = {
  'assets/platform-logos/51job.png': 'e73bee34b76f718d3d1756a86749a6154fbc68f891b946920c2a6e84840c7b71',
  'assets/platform-logos/beisen.png': 'd9f738dd638fd6663cdbc0e31ab0b36107b0068ef21c3a9e4ba5c0b5cd2adda0',
  'assets/platform-logos/dayee.png': 'd643c80d64ee11f92f6438bf19f497497f3387994702f962f1e3d2530a971a12',
  'assets/platform-logos/feishu.png': 'ac6f456cfac61d5654a0bfc93a359f380c3c4c1adccc8a5de60914316401ee28',
  'assets/platform-logos/guopin.png': '33439fd50010a1a2e360c859a4ca69cb41fa09c41be3f324529a5f3d67712c04',
  'assets/platform-logos/yingjiesheng.png': 'ea67c5cf9108d6a8457e80ac7a3ed6b2f1b738c764355f026b489a30d146c167',
  'assets/platform-logos/zhaopin.png': '3108b01a2c981408ce2689487d2acb1d6ac480e046a86343ba3dcae1451e762b'
};

export function validatePaths(files) {
  if (!files.length || new Set(files).size !== files.length) throw new Error('发布清单为空或重复');
  for (const name of files) {
    if (!/^[a-zA-Z0-9_./-]+$/.test(name) || name.startsWith('/') || name.split('/').some(p => p === '.' || p === '..' || !p)) throw new Error(`非法发布路径：${name}`);
    const messages = /^_locales\/[\w-]+\/messages\.json$/.test(name);
    const localData = /\.(?:base|jpe?g|webp|png|zip|pem|key|p12|pfx|pdf|docx?|xlsx?|csv|har|sqlite3?)$/i;
    const reviewedAsset = name === jobTemplate || Object.hasOwn(platformLogoHashes, name);
    if ((localData.test(name) && !reviewedAsset) || (/\.json$/i.test(name) && name !== 'manifest.json' && !messages)) throw new Error('禁止附带个人模板、截图、文档、配置或密钥文件');
    if (/^(?:node_modules|docs|test|server|scripts|dist|assets\/store)\//.test(name) || /(?:^|\/)\./.test(name) || name === 'AGENTS.md') throw new Error(`禁止打包开发文件：${name}`);
  }
}

export function validateReferences(entries) {
  const exists = name => Object.hasOwn(entries, name) || Object.keys(entries).some(file => file.startsWith(`${name.replace(/\/$/, '')}/`));
  const check = (owner, ref) => {
    if (/^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(ref)) return;
    const clean = ref.split(/[?#]/)[0];
    if (!clean) return;
    const target = path.posix.normalize(path.posix.join(path.posix.dirname(owner), clean));
    if (!exists(target)) throw new Error(`资源缺失：${owner} → ${ref}`);
  };
  for (const logo of Object.keys(platformLogoHashes)) check('app.js', logo);
  check('app.js', 'assets/platform-logos/NOTICE.md');
  // 第三方脚本通常不扫描。单独校验发布版 Worker 的新增导入、数据索引与字体回退路径。
  const worker = 'vendor/pdfjs/pdf.worker.min.mjs';
  const code = Buffer.from(entries[worker] || []).toString();
  const index = code?.match(/createCMapReader\((\[.*\])\);/);
  if (!index) throw new Error('资源缺失：PDF.js 字符映射索引');
  check(worker, '../../workbench-pdf-cmaps.js');
  for (const { file } of JSON.parse(index[1])) check('workbench-pdf-cmaps.js', file);
  for (const [, font] of code.matchAll(/"([\w-]+\.(?:ttf|pfb))"/g)) check(worker, 'standard_fonts/' + font);
  for (const [name, bytes] of Object.entries(entries)) {
    if (name.startsWith('vendor/') || !/\.(?:js|mjs|css|html)$/.test(name)) continue;
    const text = Buffer.from(bytes).toString('utf8');
    const patterns = name.endsWith('.html') ? [/(?:src|href)=["']([^"']+)["']/g]
      : name.endsWith('.css') ? [/url\(\s*["']?([^"')\s]+)["']?\s*\)/g]
      : [/(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s*)["'](\.[^"']+)["']/g, /new URL\(\s*["']([^"']+)["']\s*,\s*import\.meta\.url/g];
    for (const pattern of patterns) for (const match of text.matchAll(pattern)) check(name, match[1]);
    // 后台和 popup 使用字符串数组注入，另有 importScripts / iframe 等静态运行时路径。
    if (/\.(?:m?js)$/.test(name)) for (const match of text.matchAll(/["']((?:[\w-]+\/)*[\w.-]+\.(?:js|mjs|html|css))["']/g)) {
      const ref = match[1];
      if (exists(ref)) continue; // chrome.scripting 与 runtime.getURL 的路径相对于扩展根目录
      check(name, ref);
    }
  }
  const manifest = JSON.parse(Buffer.from(entries['manifest.json']).toString());
  for (const ref of [manifest.background?.service_worker, manifest.options_page, ...manifest.sandbox.pages]) check('manifest.json', ref);
  const messages = JSON.parse(Buffer.from(entries[`_locales/${manifest.default_locale}/messages.json`]).toString());
  for (const value of [manifest.name, manifest.description]) {
    const key = value.match(/^__MSG_(\w+)__$/)?.[1];
    if (!messages[key]?.message) throw new Error(`语言消息缺失：${value}`);
  }
}

// ZIP 只使用标准 DEFLATE 和原样存储，逐文件选择体积较小的一种。
async function zipRelease(entries) {
  const chunks = [];
  const zip = new Zip((error, data) => {
    if (error) throw error;
    chunks.push(data);
  });
  for (const [name, bytes] of Object.entries(entries)) {
    const file = new ZipPassThrough(name);
    file.mtime = stamp;
    const compressed = await zopfli.deflateAsync(bytes, { numiterations: 8, blocksplittingmax: 25 });
    if (compressed.length < bytes.length) {
      // 让 fflate 通过原文计算 CRC 和长度，再把压缩数据写入 ZIP。
      file.compression = 8;
      file.process = (_, final) => file.ondata(null, compressed, final);
    }
    zip.add(file);
    file.push(bytes, true);
  }
  zip.end();
  return Buffer.concat(chunks);
}

export async function compileFile(name, source) {
  if (Object.hasOwn(platformLogoHashes, name) && sha256(source) !== platformLogoHashes[name]) {
    throw new Error(`平台图标内容已变化，请核对来源和文件：${name}`);
  }
  if (name === jobTemplate && sha256(source) !== jobTemplateSha256) {
    throw new Error('飞书空模板内容已变化，请先核对来源和隐私，禁止打包未经审核的表格');
  }
  const isQr = name === 'vendor/jsqr/jsQR.js';
  if (!isQr && (name.startsWith('vendor/') || !/\.(?:js|css)$/.test(name))) return source;
  const result = await transform(source.toString(), { loader: name.endsWith('.css') ? 'css' : 'js',
    minifyWhitespace: true, minifySyntax: false, minifyIdentifiers: false, legalComments: 'inline', charset: 'utf8' });
  if (result.warnings.length) throw new Error(`构建警告：${name}: ${result.warnings.map(w => w.text).join('; ')}`);
  const notice = isQr ? '/* OfferRich modification: whitespace minified with esbuild. */\n' : '';
  return Buffer.from(notice + result.code);
}

export async function compileRelease() {
  validatePaths(releaseFiles);
  const manifest = JSON.parse(await readFile(path.join(root, 'manifest.json'), 'utf8'));
  const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
  if (!/^\d+\.\d+\.\d+$/.test(manifest.version) || pkg.version !== manifest.version) throw new Error('产品版本不一致');
  const entries = {}, sources = {};
  for (const name of [...releaseFiles].sort()) {
    const sourcePath = path.join(root, name);
    // 拒绝文件以及父目录的符号链接，白名单不能间接读取工作区外的文件。
    let cursor = root;
    for (const part of name.split('/')) { cursor = path.join(cursor, part); if ((await lstat(cursor)).isSymbolicLink()) throw new Error(`发布路径包含符号链接：${name}`); }
    const source = await readFile(sourcePath);
    entries[name] = await compileFile(name, source);
    sources[name] = source;
  }
  for (const [name, constant] of [['content/content.js', 'CONTENT_RUNTIME_VERSION'], ['content/floating-ui.js', 'FLOATING_UI_VERSION']]) {
    if (Buffer.from(entries[name]).toString().match(new RegExp(`${constant}\\s*=\\s*"([^"]+)"`))?.[1] !== manifest.version) throw new Error(`运行时版本不一致：${name}`);
  }
  if (Buffer.from(entries['update-log.js']).toString().match(/"(\d+\.\d+\.\d+)":/)?.[1] !== manifest.version) throw new Error('更新日志版本不一致');
  const packed = await packPdfCMaps(entries, sha256);
  validatePaths(Object.keys(entries));
  validateReferences(entries);
  const files = Object.entries(entries).map(([name, output]) => {
    const inputs = packed.get(name);
    const source = inputs ? Buffer.concat(inputs.map(input => sources[input])) : sources[name];
    return { path: name, sourceBytes: source.length, bytes: output.length, sourceSha256: sha256(source), sha256: sha256(output),
      ...(inputs && { inputs: inputs.map(path => ({ path, bytes: sources[path].length, sha256: sha256(sources[path]) })) }) };
  });
  const zipped = await zipRelease(entries);
  const roundtrip = unzipSync(zipped);
  for (const [name, data] of Object.entries(entries)) if (sha256(roundtrip[name]) !== sha256(data)) throw new Error(`ZIP回读不一致：${name}`);
  const report = { version: manifest.version, files, sourceBytes: files.reduce((n, f) => n + f.sourceBytes, 0),
    unpackedBytes: files.reduce((n, f) => n + f.bytes, 0), zipBytes: zipped.length, sha256: sha256(zipped) };
  return { entries, zipped, report };
}

export async function build() {
  const { entries, zipped, report } = await compileRelease();
  const dist = path.join(root, 'dist');
  await mkdir(dist, { recursive: true });
  const base = `OfferRich-Edge-${report.version}`;
  const temp = await mkdtemp(path.join(dist, '.build-'));
  try {
    for (const [name, bytes] of Object.entries(entries)) {
      const target = path.join(temp, name); await mkdir(path.dirname(target), { recursive: true }); await writeFile(target, bytes);
    }
    await rm(path.join(dist, base), { recursive: true, force: true });
    await rename(temp, path.join(dist, base));
    await writeFile(path.join(dist, `${base}.zip`), zipped);
    await writeFile(path.join(dist, `${base}.zip.sha256`), `${report.sha256}  ${base}.zip\n`);
    await writeFile(path.join(dist, `${base}.build.json`), `${JSON.stringify(report, null, 2)}\n`);
  } finally { await rm(temp, { recursive: true, force: true }); }
  console.log(`${base}: ${report.files.length} 文件，解压 ${report.unpackedBytes} 字节，ZIP ${report.zipBytes} 字节。\nSHA-256 ${report.sha256}`);
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await build();
