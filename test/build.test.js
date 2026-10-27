import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import sharp from 'sharp';
import { unzipSync } from 'fflate';
import { compileRelease, validatePaths, validateReferences, sha256 } from '../scripts/build.mjs';

const compiled = await compileRelease();

test('发布清单拒绝开发文件、路径穿越与重复文件，静态资源缺失即失败', () => {
  for (const file of ['../secret.js', '/tmp/secret.js', 'docs/a.js', 'test/a.js', 'server/a.js', 'node_modules/x.js', 'package.json', 'assets/store/a.png']) {
    assert.throws(() => validatePaths([file]));
  }
  assert.throws(() => validatePaths(['app.js', 'app.js']));
  const broken = { ...compiled.entries }; delete broken['content/qr-drop.js'];
  assert.throws(() => validateReferences(broken), /资源缺失/);
  const brokenImage = { ...compiled.entries }; delete brokenImage['assets/feishu-guide/16-account-policy-denied.webp'];
  assert.throws(() => validateReferences(brokenImage), /资源缺失/);
});

test('发布产物包含全部离线依赖与许可，排除源图、开发依赖和用户数据', () => {
  const unpacked = unzipSync(compiled.zipped);
  assert.equal(Object.keys(unpacked).length, 289);
  assert.equal(Object.keys(unpacked).filter(n => n.endsWith('.webp')).length, 16);
  assert.ok(!Object.keys(unpacked).some(n => /^(?:docs|test|scripts|node_modules|server|assets\/store)\//.test(n) || n.startsWith('assets/feishu-guide/') && n.endsWith('.jpg')));
  for (const file of compiled.report.files) {
    assert.equal(sha256(unpacked[file.path]), file.sha256);
    if (file.path.startsWith('vendor/')) assert.equal(file.sourceSha256, file.sha256);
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

test('全部16张教程保留像素尺寸、没有附加元数据，并与质量报告对应', async () => {
  const report = JSON.parse(await readFile(new URL('../scripts/guide-image-report.json', import.meta.url), 'utf8'));
  assert.equal(report.images.length, 16);
  for (const image of report.images) {
    const meta = await sharp(compiled.entries[image.output]).metadata();
    assert.deepEqual([meta.width, meta.height], [image.width, image.height]);
    assert.equal(meta.format, 'webp');
    assert.ok(!meta.exif && !meta.xmp && !meta.iptc && !meta.icc);
    assert.ok(image.psnrDb >= 40);
    assert.equal(sha256(compiled.entries[image.output]), image.outputSha256);
    assert.ok(image.outputBytes < image.sourceBytes);
  }
});
