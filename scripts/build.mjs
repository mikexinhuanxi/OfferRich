import { readFile, writeFile, mkdir, mkdtemp, rm, rename, lstat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { transform } from 'esbuild';
import { zipSync, unzipSync } from 'fflate';

export const root = fileURLToPath(new URL('../', import.meta.url));
export const sha256 = data => createHash('sha256').update(data).digest('hex');
export const releaseFiles = JSON.parse(await readFile(new URL('./release-files.json', import.meta.url), 'utf8'));
const stamp = new Date(2000, 0, 1);

export function validatePaths(files) {
  if (!files.length || new Set(files).size !== files.length) throw new Error('发布清单为空或重复');
  for (const name of files) {
    if (!/^[a-zA-Z0-9_./-]+$/.test(name) || name.startsWith('/') || name.split('/').some(p => p === '.' || p === '..' || !p)) throw new Error(`非法发布路径：${name}`);
    if (/^(?:node_modules|docs|test|server|scripts|dist)\//.test(name) || /(?:^|\/)(?:\.env|package(?:-lock)?\.json)/.test(name) || name.startsWith('assets/store/')) throw new Error(`禁止打包开发文件：${name}`);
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

export async function compileRelease() {
  validatePaths(releaseFiles);
  const manifest = JSON.parse(await readFile(path.join(root, 'manifest.json'), 'utf8'));
  const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
  if (!/^\d+\.\d+\.\d+$/.test(manifest.version) || pkg.version !== manifest.version) throw new Error('产品版本不一致');
  const entries = {}, files = [];
  for (const name of [...releaseFiles].sort()) {
    const sourcePath = path.join(root, name);
    // 拒绝文件以及父目录的符号链接，白名单不能间接读取工作区外的文件。
    let cursor = root;
    for (const part of name.split('/')) { cursor = path.join(cursor, part); if ((await lstat(cursor)).isSymbolicLink()) throw new Error(`发布路径包含符号链接：${name}`); }
    const source = await readFile(sourcePath);
    let output = source;
    if (!name.startsWith('vendor/') && /\.(?:js|css)$/.test(name)) {
      const result = await transform(source.toString(), { loader: name.endsWith('.css') ? 'css' : 'js',
        minifyWhitespace: true, minifySyntax: false, minifyIdentifiers: false, legalComments: 'inline', charset: 'utf8' });
      if (result.warnings.length) throw new Error(`构建警告：${name}: ${result.warnings.map(w => w.text).join('; ')}`);
      output = Buffer.from(result.code);
    }
    entries[name] = output;
    files.push({ path: name, sourceBytes: source.length, bytes: output.length, sourceSha256: sha256(source), sha256: sha256(output) });
  }
  for (const [name, constant] of [['content/content.js', 'CONTENT_RUNTIME_VERSION'], ['content/floating-ui.js', 'FLOATING_UI_VERSION']]) {
    if (Buffer.from(entries[name]).toString().match(new RegExp(`${constant}\\s*=\\s*"([^"]+)"`))?.[1] !== manifest.version) throw new Error(`运行时版本不一致：${name}`);
  }
  if (Buffer.from(entries['update-log.js']).toString().match(/"(\d+\.\d+\.\d+)":/)?.[1] !== manifest.version) throw new Error('更新日志版本不一致');
  const imageReport = JSON.parse(await readFile(new URL('./guide-image-report.json', import.meta.url), 'utf8'));
  for (const item of imageReport.images) {
    if (!entries[item.output] || sha256(entries[item.output]) !== item.outputSha256 || sha256(await readFile(path.join(root, item.source))) !== item.sourceSha256) throw new Error(`教程图片已改变，请重新优化并检查：${item.output}`);
    if (entries[item.source]) throw new Error(`发布包不应重复包含 JPEG 源图：${item.source}`);
  }
  validateReferences(entries);
  const zipped = zipSync(Object.fromEntries(Object.entries(entries).map(([name, bytes]) => [name, [bytes, { level: 9, mtime: stamp }]])));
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
