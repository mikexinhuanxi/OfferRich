import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { unzipSync } from 'fflate';
import { compileRelease, root, sha256 } from './build.mjs';

const { entries, zipped, report } = await compileRelease();
const base = path.join(root, 'dist', `OfferRich-Edge-${report.version}`);
const actualZip = await readFile(`${base}.zip`);
if (sha256(actualZip) !== sha256(zipped)) throw new Error('安装包与当前源码的确定性构建不一致');
if (JSON.stringify(JSON.parse(await readFile(`${base}.build.json`, 'utf8'))) !== JSON.stringify(report)) throw new Error('构建报告与产物不一致');
if ((await readFile(`${base}.zip.sha256`, 'utf8')).split(/\s/)[0] !== report.sha256) throw new Error('SHA-256校验文件不一致');
const actual = unzipSync(actualZip);
const diskFiles = (await readdir(base, { recursive: true, withFileTypes: true })).filter(f => f.isFile()).map(f => path.relative(base, path.join(f.parentPath, f.name))).sort();
if (JSON.stringify(diskFiles) !== JSON.stringify(Object.keys(entries).sort()) || JSON.stringify(Object.keys(actual).sort()) !== JSON.stringify(diskFiles)) throw new Error('产物存在缺失或额外文件');
for (const [name, expected] of Object.entries(entries)) {
  if (sha256(actual[name]) !== sha256(expected) || sha256(await readFile(path.join(base, name))) !== sha256(expected)) throw new Error(`产物不一致：${name}`);
  if (/\.(?:js|mjs)$/.test(name)) {
    const result = spawnSync(process.execPath, ['--check', path.join(base, name)], { encoding: 'utf8' });
    if (result.status !== 0) throw new Error(`产物语法错误：${name}\n${result.stderr}`);
  }
}
console.log(`产物校验通过：${diskFiles.length} 文件，源码重建/ZIP/解压目录/报告/哈希一致；所有 JS 语法通过。`);
