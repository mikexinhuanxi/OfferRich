/* Shared by the extension page and its isolated Word preview. */
(() => {
  const LIMITS = Object.freeze({ inputBytes: 25 * 1024 ** 2, expandedBytes: 80 * 1024 ** 2, entries: 2000, pages: 200 });
  function validateFile(files) {
    if (files.length !== 1) throw new Error('每次请选择一个 Word 文档（.docx）。');
    const file = files[0];
    if (/\.doc$/i.test(file.name)) throw new Error('旧版 .doc 暂不支持，请先在 Word / WPS 中另存为 .docx。');
    if (!/\.docx$/i.test(file.name)) throw new Error('请选择 .docx 格式的 Word 文档，不支持 .docm、加密文档或其他格式。');
    if (!file.size || file.size > LIMITS.inputBytes) throw new Error('Word 文档需大于 0 且不超过 25 MB。');
    return file;
  }
  // Read the central directory before inflating any entries. ZIP64, split,
  // encrypted and unusually large packages are outside this local tool's scope.
  function inspectPackage(buffer) {
    const bytes = new Uint8Array(buffer), view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const invalid = () => { throw new Error('无法读取此 DOCX，请确认文件完整、未加密，且不是重命名的 .doc 文件。'); };
    if (bytes.length < 22 || bytes.length > LIMITS.inputBytes || view.getUint32(0, true) !== 0x04034b50) invalid();
    let end = -1;
    for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
      if (view.getUint32(i, true) === 0x06054b50 && i + 22 + view.getUint16(i + 20, true) === bytes.length) { end = i; break; }
    }
    if (end < 0 || view.getUint16(end + 4, true) || view.getUint16(end + 6, true)) invalid();
    const count = view.getUint16(end + 10, true), size = view.getUint32(end + 12, true), start = view.getUint32(end + 16, true);
    if (!count || count > LIMITS.entries) throw new Error('文档内部文件过多，最多支持 2000 项，请精简文档后重试。');
    if (view.getUint16(end + 8, true) !== count || start + size !== end) invalid();
    const names = new Set(), decoder = new TextDecoder(); let offset = start, expanded = 0;
    for (let i = 0; i < count; i++) {
      if (offset + 46 > end || view.getUint32(offset, true) !== 0x02014b50) invalid();
      const flags = view.getUint16(offset + 8, true), method = view.getUint16(offset + 10, true);
      const length = view.getUint16(offset + 28, true), extra = view.getUint16(offset + 30, true), comment = view.getUint16(offset + 32, true);
      const compressed = view.getUint32(offset + 20, true), uncompressed = view.getUint32(offset + 24, true), local = view.getUint32(offset + 42, true);
      const next = offset + 46 + length + extra + comment;
      if (next > end || flags & 1 || ![0, 8].includes(method) || local + 30 > start || view.getUint32(local, true) !== 0x04034b50) invalid();
      if (local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true) + compressed > start) invalid();
      const name = decoder.decode(bytes.subarray(offset + 46, offset + 46 + length));
      if (!name || names.has(name) || name.includes('\\') || name.startsWith('/') || name.split('/').includes('..')) invalid();
      if (/vbaProject\.bin$|^word\/embeddings\//i.test(name)) throw new Error('此文档含宏或嵌入对象，请移除后另存为普通 DOCX 再转换。');
      expanded += uncompressed;
      if (expanded > LIMITS.expandedBytes || uncompressed > 32 * 1024 ** 2) throw new Error('文档解压后过大（总计最多 80 MB、单项最多 32 MB），请精简图片或拆分文档。');
      names.add(name); offset = next;
    }
    if (offset !== end || !names.has('[Content_Types].xml') || !names.has('word/document.xml')) invalid();
    return { entries: count, expandedBytes: expanded };
  }
  globalThis.OfferWordCore = Object.freeze({ LIMITS, validateFile, inspectPackage });
})();
