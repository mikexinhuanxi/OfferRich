import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, mkdir, mkdtemp, writeFile, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createCMapReader } from '../workbench-pdf-cmaps.js';
import { packPdfCMaps } from '../scripts/pack-pdf-cmaps.mjs';
import vm from 'node:vm';
import { unzipSync } from 'fflate';
import { compileFile, compileRelease, validatePaths, validateReferences, sha256, releaseFiles } from '../scripts/build.mjs';

const compiled = await compileRelease();

test('发布清单拒绝开发文件、路径穿越与重复文件，静态资源缺失即失败', () => {
  for (const file of ['../secret.js', '/tmp/secret.js', 'docs/a.js', 'test/a.js', 'server/a.js', 'node_modules/x.js', 'package.json', 'assets/store/a.png', 'assets/secret.base', 'assets/screen.webp', 'assets/private.pem',
    'export.json', 'assets/resume.pdf', 'bookmarks.csv', 'hidden/.env', '.git/config', '.npmrc', '.workbuddy/state.js', 'AGENTS.md']) {
    assert.throws(() => validatePaths([file]));
  }
  assert.throws(() => validatePaths(['app.js', 'app.js']));
  for (const name of ['content/qr-drop.js', 'feishu-setup.js', 'feishu-template-create.js', 'feishu-check.js', 'feishu-share-setup.js', 'feishu-comparison.js', 'assets/feishu-guide/01-app-credentials.svg', 'assets/feishu-guide/offerrich-job.base',
    'assets/platform-logos/dayee.png', 'assets/platform-logos/NOTICE.md',
    'workbench-pdf-cmaps.js', 'vendor/pdfjs/cmaps/UniGB.bin', 'vendor/pdfjs/standard_fonts/LiberationSans-Bold.ttf']) {
    const broken = { ...compiled.entries };
    delete broken[name];
    assert.throws(() => validateReferences(broken), /资源缺失/);
  }
});

test('只打包七个已核对的平台图标，拒绝同名替换和其他图片', async () => {
  const unpacked = unzipSync(compiled.zipped);
  const logos = ['51job', 'beisen', 'dayee', 'feishu', 'guopin', 'yingjiesheng', 'zhaopin'];
  const paths = logos.map(logo => `assets/platform-logos/${logo}.png`);
  assert.deepEqual(Object.keys(unpacked).filter(file => /\.png$/i.test(file)).sort(), paths);
  assert.throws(() => validatePaths(['assets/platform-logos/extra.png']));
  for (const name of paths) {
    const original = await readFile(new URL('../' + name, import.meta.url));
    assert.ok(original.equals(unpacked[name]));
    assert.equal(original.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
    assert.ok(Buffer.from(unpacked['app.js']).includes(name));
    await assert.rejects(compileFile(name, Buffer.from('changed')), /平台图标内容已变化/);
  }
});

test('只打包核对过的飞书空模板，拒绝同名替换、其他导出件和修改过的文件', async () => {
  const name = 'assets/feishu-guide/offerrich-job.base';
  const original = await readFile(new URL('../' + name, import.meta.url));
  const unpacked = unzipSync(compiled.zipped);
  assert.deepEqual(Object.keys(unpacked).filter(file => /\.base$/i.test(file)), [name]);
  assert.ok(original.equals(unpacked[name]));
  assert.throws(() => validatePaths(['assets/feishu-guide/other.base']));
  assert.throws(() => validatePaths(['assets/other/offerrich-job.base']));
  await assert.rejects(compileFile(name, Buffer.from('{}')), /飞书空模板内容已变化/);
  const changed = Buffer.from(original);
  changed[0] ^= 1;
  await assert.rejects(compileFile(name, changed), /飞书空模板内容已变化/);
});

test('关于页直接链接 GitHub 源码与公开反馈，不携带个人参数或加载外部素材', () => {
  const html = Buffer.from(compiled.entries['index.html']).toString();
  assert.match(html, /data-view-tab="about">关于</);
  const about = html.split('id="view-about"')[1].split('</main>')[0];
  const links = [...about.matchAll(/<a\s+([^>]+)>([\s\S]*?)<\/a>/g)];
  const repo = 'https://github.com/mikexinhuanxi/OfferRich';
  assert.deepEqual(links.map(([, attrs]) => attrs.match(/href="([^"]+)"/)?.[1]), [repo, repo + '/issues']);
  for (const [, attrs] of links) {
    assert.match(attrs, /target="_blank"/);
    assert.match(attrs, /rel="noopener noreferrer"/);
    assert.match(attrs, /referrerpolicy="no-referrer"/);
    assert.doesNotMatch(attrs, /\b(?:ping|onclick|hidden)=?/);
  }
  assert.match(links[0][2], /查看源码/);
  assert.ok(links[0][2].includes(new URL(repo).host + new URL(repo).pathname));
  assert.match(about, /反馈公开可见.*虚构资料/);
  assert.doesNotMatch(about, /(?:src|srcset)="https?:|<iframe|<script|reward-code|feishu\.cn/i);
  assert.doesNotMatch(html, /<link[^>]*href="https?:/i);
});

test('发布产物包含全部离线依赖与许可，排除源图、开发依赖和用户数据', () => {
  const unpacked = unzipSync(compiled.zipped);
  const packed = compiled.report.files.flatMap(f => f.inputs || []);
  const regular = compiled.report.files.filter(f => !f.inputs);
  assert.deepEqual([...regular, ...packed].map(f => f.path).sort(), [...releaseFiles].sort());
  assert.equal(packed.length, 168);
  assert.ok(packed.every(f => f.path.endsWith('.bcmap')));
  const packs = compiled.report.files.filter(f => f.inputs);
  assert.equal(packs.length, 6);
  assert.ok(packs.every(f => f.bytes < f.sourceBytes));
  assert.equal(regular.filter(f => /\.(ttf|pfb)$/.test(f.path)).length, 14);
  assert.ok(!Object.keys(unpacked).some(n => n.includes('quickjs-eval')));
  assert.ok(!unpacked['assets/offer/award-wreath.source.svg']);
  for (const name of ['award-wreath.svg', 'LICENSE-award-wreath.md', 'README.md']) assert.ok(unpacked['assets/offer/' + name]);
  for (const file of ['openjpeg.wasm','jbig2.wasm','qcms_bg.wasm','openjpeg_nowasm_fallback.js','jbig2_nowasm_fallback.js']) {
    assert.ok(unpacked['vendor/pdfjs/wasm/' + file]);
  }
  assert.ok(unpacked.LICENSE);
  assert.ok(!Object.keys(unpacked).some(n => /\.(?:webp|jpe?g|pem|key)$/i.test(n)));
  assert.ok(!Object.keys(unpacked).some(n => /^(?:docs|test|scripts|node_modules|server|assets\/store)\//.test(n) || n.startsWith('assets/feishu-guide/') && n.endsWith('.jpg')));
  for (const file of compiled.report.files) {
    assert.equal(sha256(unpacked[file.path]), file.sha256);
    if (/\.(?:html|m?js)$/.test(file.path)) assert.doesNotMatch(Buffer.from(unpacked[file.path]).toString(), /quickjs-eval/i);
    if (file.path.startsWith('vendor/') && !file.inputs && !['vendor/pdfjs/pdf.worker.min.mjs','vendor/jsqr/jsQR.js'].includes(file.path)) {
      assert.equal(file.sourceSha256, file.sha256);
    }
  }
  assert.ok(compiled.report.files.find(f => f.path === 'app.js').bytes < compiled.report.files.find(f => f.path === 'app.js').sourceBytes);
});

test('压缩后模型的换行备注、公司岗位与流程数据保持原语义', async () => {
  const source = vm.createContext({}), output = vm.createContext({});
  for (const name of ['resume-schema.js', 'company-bookmarks.js', 'update-log.js']) {
    vm.runInContext(await readFile(new URL(`../${name}`, import.meta.url), 'utf8'), source);
    vm.runInContext(Buffer.from(compiled.entries[name]).toString(), output);
  }
  const fixture = { id: 'a', company: '公司 <&>', position: '工程师', note: '第一行\n  第二行', stage: 'interview', interviewFlow: { nodes: [{ id: 'n', title: '初面', x: 0, y: 0 }], edges: [] } };
  assert.equal(JSON.stringify(output.OfferCompanyBookmarks.normalizeBookmark(fixture, 123)), JSON.stringify(source.OfferCompanyBookmarks.normalizeBookmark(fixture, 123)));
  assert.equal(JSON.stringify(output.OfferResumeSchema.RESUME_EDITOR_SCHEMA), JSON.stringify(source.OfferResumeSchema.RESUME_EDITOR_SCHEMA));
  assert.equal(JSON.stringify(output.OfferUpdateLog.getReleaseHistory()), JSON.stringify(source.OfferUpdateLog.getReleaseHistory()));
});

test('飞书教程使用本地 SVG 示意图，禁用内嵌截图、外链和脚本', () => {
  const guides = releaseFiles.filter(name => name.startsWith('assets/feishu-guide/') && name !== 'assets/feishu-guide/offerrich-job.base');
  assert.equal(guides.length, 11);
  for (const name of guides) {
    assert.match(name, /\.svg$/);
    const vector = Buffer.from(compiled.entries[name]).toString();
    assert.match(vector, /<svg /);
    assert.doesNotMatch(vector, /<(?:image|script|foreignObject|metadata)\b|href=|data:|url\(/i);
  }
});

test('PDF.js 升级或关闭 Worker 资源读取时拒绝套用旧的压缩适配', async () => {
  const modules = ['vendor/pdfjs/pdf.min.mjs', 'vendor/pdfjs/pdf.worker.min.mjs'];
  const entries = { 'workbench-pdf.js': compiled.entries['workbench-pdf.js'] };
  for (const name of modules) entries[name] = await readFile(new URL('../' + name, import.meta.url));
  for (const name of modules) {
    await assert.rejects(packPdfCMaps({ ...entries, [name]: Buffer.from('changed') }, sha256), /版本改变/);
  }
  await assert.rejects(packPdfCMaps({ ...entries, 'workbench-pdf.js': 'useWorkerFetch:false' }, sha256), /读取入口/);
  await assert.rejects(packPdfCMaps(entries, sha256), /清单不完整/);
});

test('发布包的字符映射按需读取，逐一还原，失败可重试且返回副本', async () => {
  const worker = compiled.entries['vendor/pdfjs/pdf.worker.min.mjs'].toString();
  const groups = JSON.parse(worker.match(/createCMapReader\((\[.*\])\);/)[1]);
  let calls = 0;
  const load = createCMapReader(groups, name => {
    if (++calls === 1) return new Response(null, { status: 404 });
    return new Response(compiled.entries[name]);
  });
  const damaged = createCMapReader(groups, name => new Response(compiled.entries[name].subarray(0, 32)));
  await assert.rejects(damaged('UniGB-UTF16-H.bcmap'));
  await assert.rejects(load('../other'), /未知/);
  await assert.rejects(load('UniGB-UTF16-H.bcmap'), /无法读取/);
  const [a, b] = await Promise.all([load('UniGB-UTF16-H.bcmap'), load('UniGB-UTF16-H.bcmap')]);
  a[0] ^= 1;
  assert.notDeepEqual(a, b);
  assert.equal(calls, 2);
  for (const f of compiled.report.files.flatMap(f => f.inputs || [])) {
    const restored = await load(path.basename(f.path));
    assert.equal(sha256(restored), f.sha256);
    assert.deepEqual(Buffer.from(restored), await readFile(new URL('../'+f.path, import.meta.url)));
  }
  assert.equal(calls, groups.length + 1);
});

// 合成未嵌入字库的 PDF，迫使发布版 Worker 走中文 CMap 和西文标准字体读取。
function textPdf() {
  const text = 'BT /C 18 Tf 30 700 Td <4E2D6587> Tj /H 12 Tf 0 -30 Td (OfferRich) Tj ET';
  let pdf = '%PDF-1.4\n';
  const offsets = [];
  for (const body of [
    '<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Count 1 /Kids [3 0 R] >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /C 4 0 R /H 6 0 R >> >> /Contents 7 0 R >>',
    '<< /Type /Font /Subtype /Type0 /BaseFont /STSong-Light /Encoding /UniGB-UCS2-H /DescendantFonts [5 0 R] >>',
    '<< /Type /Font /Subtype /CIDFontType0 /BaseFont /STSong-Light /CIDSystemInfo << /Registry (Adobe) /Ordering (GB1) /Supplement 4 >> >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${text.length} >>\nstream\n${text}\nendstream`
  ]) {
    offsets.push(pdf.length);
    pdf += `${offsets.length} 0 obj\n${body}\nendobj\n`;
  }
  const pos = pdf.length;
  pdf += 'xref\n0 8\n0000000000 65535 f \n' + offsets.map(n => `${String(n).padStart(10,'0')} 00000 n \n`).join('');
  return new TextEncoder().encode(pdf + `trailer\n<< /Size 8 /Root 1 0 R >>\nstartxref\n${pos}\n%%EOF`);
}

test('实际发布模块通过 PDF.js 解析中英文并请求本地数据包', async t => {
  const dir = await mkdtemp(path.join(tmpdir(), 'offer-pdf-test-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await mkdir(path.join(dir, 'vendor/pdfjs'), { recursive: true });
  await writeFile(path.join(dir, 'package.json'), '{"type":"module"}');
  for (const name of ['vendor/pdfjs/pdf.min.mjs','vendor/pdfjs/pdf.worker.min.mjs','workbench-pdf-cmaps.js']) {
    await writeFile(path.join(dir, name), compiled.entries[name]);
  }
  const root = pathToFileURL(await realpath(dir) + path.sep);
  const local = [];
  t.mock.method(globalThis, 'fetch', async url => {
    const href = new URL(url).href;
    assert.ok(href.startsWith(root.href));
    const file = href.slice(root.href.length);
    local.push(file);
    assert.ok(compiled.entries[file]);
    return new Response(compiled.entries[file]);
  });
  const pdfjs = await import(new URL('vendor/pdfjs/pdf.min.mjs', root));
  pdfjs.GlobalWorkerOptions.workerSrc = new URL('vendor/pdfjs/pdf.worker.min.mjs', root).href;
  const task = pdfjs.getDocument({ data: textPdf(), useWorkerFetch: true, useSystemFonts: false, cMapPacked: true,
    cMapUrl: new URL('vendor/pdfjs/cmaps/', root).href, standardFontDataUrl: new URL('vendor/pdfjs/standard_fonts/', root).href });
  try {
    const doc = await task.promise;
    const page = await doc.getPage(1);
    const text = (await page.getTextContent()).items.map(item => item.str).join('');
    assert.equal(text, '中文OfferRich');
    assert.ok((await page.getOperatorList()).fnArray.length > 0);
    assert.ok(local.includes('vendor/pdfjs/cmaps/UniGB.bin'));
    assert.ok(local.includes('vendor/pdfjs/standard_fonts/LiberationSans-Regular.ttf'));
  } finally { await task.destroy(); }
});
