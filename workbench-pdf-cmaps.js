// 仅供发布包的 PDF.js Worker 使用。索引由构建器生成，文件名来自扩展自身。
async function unpack({ file, stride, sizes }, read) {
  const response = await read(file);
  if (!response.ok || !response.body) throw new Error(`无法读取 PDF 字符映射包 ${file}`);
  const stream = response.body.pipeThrough(new DecompressionStream('deflate'));
  const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
  if (bytes.length !== Object.values(sizes).reduce((sum, length) => sum + length, 0)) {
    throw new Error(`PDF 字符映射包长度异常 ${file}`);
  }
  const parts = new Map(Object.entries(sizes).map(([name, size]) => [name, new Uint8Array(size)]));
  let offset = 0;
  const max = Math.max(...Object.values(sizes));
  for (let start = 0; start < max; start += stride) {
    for (const target of parts.values()) {
      if (start >= target.length) continue;
      const size = Math.min(stride, target.length - start);
      target.set(bytes.subarray(offset, offset + size), start);
      offset += size;
    }
  }
  return parts;
}

export function createCMapReader(groups, read = file => fetch(new URL(file, import.meta.url))) {
  const cache = new Map();
  return async name => {
    const group = groups.find(item => Object.hasOwn(item.sizes, name));
    if (!group) throw new Error('未知 PDF 字符映射');
    if (!cache.has(group)) {
      cache.set(group, unpack(group, read).catch(error => { cache.delete(group); throw error; }));
    }
    // PDF.js 可以转移或修改返回的缓冲区，不向它暴露缓存本身。
    return (await cache.get(group)).get(name).slice();
  };
}
