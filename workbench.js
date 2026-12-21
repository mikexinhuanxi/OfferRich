import { LIMITS, parsePages, safeStem, formatBytes, validateImages, detectCompressionInput, compressImage, makeImagePdf, makeZip } from './workbench-core.js';
const $ = id => document.getElementById(`wb-${id}`);
const tools = [...document.querySelectorAll('[data-wb-tool]')];
let tool = 'pdf', files = [], results = [], outputBytes = 0, controller = null, loadingTask = null, renderTask = null;
let previewUrls = [], selected = -1;
let compressionType = null;
let wordPreview = null;
const downloadUrls = new Set();
const isPdfInput = () => tool === 'pdf' || tool === 'compress' && compressionType === 'pdf';
const isPdfOutput = () => tool === 'image-pdf' || tool === 'compress' && compressionType === 'pdf';
const toolNames = { pdf: 'PDF 转图片', compress: '文件压缩', 'image-pdf': '图片转 PDF', 'word-pdf': 'Word 转 PDF' };
const previewHints = {
  pdf: '转换后可逐页预览，单独下载图片或打包下载。',
  compress: '压缩后可查看文件大小变化，预览图片或 PDF 首页。',
  'image-pdf': '合并后可预览第一页，下载 PDF 查看全部页面。',
  'word-pdf': '生成预览后请核对文字、图片和分页，再导出 PDF。'
};
function status(message, tone = 'busy') {
  $('status').dataset.tone = tone;
  $('status').textContent = message;
}
// 只在用户仍看着启动按钮时补滚一小段，切页或主动离开后不抢滚动位置。
function revealStatus() {
  const rect = $('start').getBoundingClientRect?.();
  if (!rect?.height || rect.bottom < 0 || rect.top >= window.innerHeight) return;
  if ($('status').getBoundingClientRect().bottom > window.innerHeight - 12) {
    $('status').scrollIntoView({ block: 'nearest', behavior: 'instant' });
  }
}
function updateToolHome(active) {
  const tone = $('status').dataset.tone;
  const hasOutput = wordPreview || results.length > 0;
  const current = active || files.length || hasOutput;
  const action = active ? '查看进度' : hasOutput ? '查看结果' : '继续处理';
  for (const button of tools) {
    const key = button.dataset.wbTool;
    $('action-' + key).textContent = current && key === tool ? action : '打开工具';
  }
  // 首页只提示任务状态，不在卡片上显示本地文件名。
  const task = $('task');
  task.hidden = !current;
  if (!current) { task.textContent = ''; return; }
  const outcome = { error: '需要检查', warning: '有提示', cancelled: '已取消' }[tone]
    || (hasOutput ? '已完成' : '文件已就绪');
  task.dataset.tone = active ? 'busy' : tone;
  task.textContent = active ? `${toolNames[tool]}正在处理。可返回查看进度或取消处理。`
    : `${toolNames[tool]} · ${outcome}。打开其他工具会清空当前文件和结果。`;
}
function updateEmptyPreview(active) {
  if (results.length || wordPreview) return;
  const tone = $('status').dataset.tone;
  const failed = tone === 'error' || tone === 'cancelled';
  $('empty-title').textContent = active ? '正在处理…' : failed ? '尚未生成结果' : files.length ? '文件已就绪' : '等待导入文件';
  $('empty-note').textContent = active ? '可以返回工作台，处理会在本页继续。' : failed ? '请根据处理提示调整文件或设置后重试。' : previewHints[tool];
}
function busy(active) {
  $('settings').disabled = active;
  tools.forEach(button => { button.disabled = active && button.dataset.wbTool !== tool; });
  $('cancel').hidden = !active;
  $('cancel').disabled = false;
  $('clear').disabled = active || (!files.length && !results.length);
  $('zip').disabled = active || !results.length;
  $('word-print').disabled = active || !wordPreview;
  $('settings').setAttribute('aria-busy', String(active));
  $('progress').hidden = !active;
  if (active) {
    $('progress').removeAttribute('value');
    status('正在准备文件…');
  }
  updateToolHome(active);
  updateEmptyPreview(active);
}
function revokePreview() {
  $('output').removeAttribute('src'); $('original').removeAttribute('src');
  previewUrls.forEach(url => URL.revokeObjectURL(url)); previewUrls = [];
}
function resetResults() {
  if ($('viewer').open) $('viewer').close();
  wordPreview?.dispose(); wordPreview = null; $('word-preview').replaceChildren(); $('word-preview').hidden = true; $('word-print').disabled = true;
  revokePreview(); results = []; outputBytes = 0; selected = -1;
  $('result-list').replaceChildren(); $('errors').replaceChildren();
  $('preview').hidden = true; $('empty').hidden = false;
  $('preview-label').textContent = ''; $('preview-info').textContent = '';
  $('download-status').textContent = ''; $('total').textContent = '暂无结果'; $('zip').disabled = true;
  $('progress').value = 0;
}
function selectResult(index) {
  const item = results[index]; if (!item) return;
  selected = index; revokePreview();
  const url = URL.createObjectURL(item.previewBlob || item.blob); previewUrls.push(url); $('output').src = url;
  $('original-wrap').hidden = !item.original;
  if (item.original) { const original = URL.createObjectURL(item.original); previewUrls.push(original); $('original').src = original; }
  $('preview').hidden = false; $('empty').hidden = true;
  $('preview-label').textContent = item.pageCount ? `${item.name} · 第 1 页图片预览` : item.name;
  const change = item.original ? ` · 原文件 ${formatBytes(item.original.size)} → ${formatBytes(item.blob.size)}（${item.blob.size < item.original.size ? '减少' : '增加'} ${Math.abs((1 - item.blob.size / item.original.size) * 100).toFixed(1)}%）` : '';
  $('preview-info').textContent = item.pageCount ? `${item.pageCount} 页 · ${formatBytes(item.blob.size)} · 此处仅预览首张图片，完整页面与留白请下载 PDF 查看。` : `${item.width} × ${item.height} px · ${formatBytes(item.blob.size)}${change}${item.limited ? ' · 为控制内存，已等比例降低输出尺寸' : ''}`;
  if (item.sourceBytes) {
    $('preview-label').textContent = `${item.name} · 第 1 页${item.unchanged ? '压缩尝试' : ''}图片预览`;
    $('preview-info').textContent = `${item.pageCount} 页 · ${formatBytes(item.sourceBytes)} → ${formatBytes(item.blob.size)} · ${item.unchanged ? '未能缩小，下载保留原文件；预览为压缩尝试效果' : `减少 ${((1 - item.blob.size / item.sourceBytes) * 100).toFixed(1)}%；下载文件为图片化 PDF`}${item.limited ? ' · 部分页面已按安全限制降低分辨率' : ''}。完整文件请下载查看。`;
  }
  $('result-list').querySelectorAll('[data-preview]').forEach(button => button.setAttribute('aria-pressed', String(Number(button.dataset.preview) === index)));
}

// 放大时复用当前预览 URL。PDF 转图片可以逐项切换，合并与压缩仍只展示生成时的首页预览。
function showViewerResult(index) {
  if (!results[index]) return;
  const focused = document.activeElement;
  if (index !== selected) selectResult(index);
  $('full-image').src = $('output').src;
  $('viewer-title').textContent = $('preview-label').textContent;
  $('switch').hidden = results.length <= 1;
  $('counter').textContent = `${index + 1} / ${results.length}`;
  $('prev').disabled = index === 0;
  $('next').disabled = index === results.length - 1;
  // 点击到边界后原按钮会禁用，焦点留在能返回的箭头上。
  if (focused === $('prev') && focused.disabled) $('next').focus({ preventScroll: true });
  if (focused === $('next') && focused.disabled) $('prev').focus({ preventScroll: true });
  $('viewport').scrollTop = $('viewport').scrollLeft = 0;
}
$('enlarge').addEventListener('click', () => {
  if (!results[selected] || $('viewer').open) return;
  $('viewport').dataset.zoom = 'fit';
  $('zoom').textContent = '原始大小';
  showViewerResult(selected);
  $('viewer').showModal();
});
$('zoom').addEventListener('click', () => {
  const fit = $('viewport').dataset.zoom !== 'fit';
  $('viewport').dataset.zoom = fit ? 'fit' : 'actual';
  $('zoom').textContent = fit ? '原始大小' : '适应宽度';
  $('viewport').scrollTop = $('viewport').scrollLeft = 0;
});
$('prev').addEventListener('click', () => showViewerResult(selected - 1));
$('next').addEventListener('click', () => showViewerResult(selected + 1));
$('viewer').addEventListener('keydown', event => {
  if (!['ArrowLeft', 'ArrowRight'].includes(event.key) || event.altKey || event.metaKey || event.ctrlKey) return;
  if (event.target === $('viewport') && $('viewport').scrollWidth > $('viewport').clientWidth) return;
  event.preventDefault();
  showViewerResult(selected + (event.key === 'ArrowLeft' ? -1 : 1));
});
$('viewer').addEventListener('close', () => {
  if ($('viewer').open) return;
  $('full-image').removeAttribute('src');
  $('viewer-title').textContent = '结果预览';
  $('result-list').querySelector('[aria-pressed="true"]')?.scrollIntoView?.({ block: 'nearest', container: 'nearest', behavior: 'instant' });
  // 放大期间若从双栏切到单栏，浏览器恢复焦点时不会自动滚到新的预览位置。
  if (document.activeElement === $('enlarge')) $('enlarge').scrollIntoView({ block: 'nearest', behavior: 'instant' });
});
function download(blob, name) {
  const url = URL.createObjectURL(blob); downloadUrls.add(url);
  const anchor = document.createElement('a'); anchor.href = url; anchor.download = name;
  document.body.append(anchor); anchor.click(); anchor.remove();
  $('download-status').textContent = `已发起下载 · ${name}`;
  setTimeout(() => { URL.revokeObjectURL(url); downloadUrls.delete(url); }, 60_000);
}
function addResult(item) {
  if (outputBytes + item.blob.size > LIMITS.outputBytes) throw new Error('本批结果已达到 160 MB，请下载已有结果后分批处理。');
  const index = results.length; results.push(item); outputBytes += item.blob.size;
  const li = document.createElement('li'), preview = document.createElement('button'), save = document.createElement('button');
  preview.type = save.type = 'button'; preview.dataset.preview = String(index); preview.className = 'wb-result-preview';
  const name = document.createElement('strong'), size = document.createElement('small');
  name.textContent = item.name; size.textContent = `${item.pageCount ? `${item.pageCount} 页` : `${item.width} × ${item.height}`} · ${formatBytes(item.blob.size)}`;
  preview.append(name, size); preview.setAttribute('aria-pressed', 'false');
  preview.addEventListener('click', () => selectResult(index));
  save.className = 'ghost-button'; save.textContent = '下载'; save.setAttribute('aria-label', `下载 ${item.name}`);
  save.addEventListener('click', () => download(item.blob, item.name));
  li.append(preview, save); $('result-list').append(li);
  $('total').textContent = `${results.length} 个结果 · 共 ${formatBytes(outputBytes)}`;
  if (selected < 0) selectResult(0);
}
function setFiles(chosen) {
  if (controller) return;
  try {
    let detected = null;
    if (tool === 'compress') detected = detectCompressionInput(chosen);
    else if (isPdfInput()) {
      if (chosen.length !== 1 || !/\.pdf$/i.test(chosen[0].name) && chosen[0].type !== 'application/pdf') throw new Error('请选择一个 PDF 文件。');
      if (!chosen[0].size || chosen[0].size > LIMITS.inputBytes) throw new Error('PDF 文件需大于 0 且不超过 100 MB。');
    } else if (tool === 'word-pdf') globalThis.OfferWordCore.validateFile(chosen);
    else validateImages(chosen);
    resetResults(); files = chosen; compressionType = detected; $('password').value = '';
    configureOptions();
    const info = chosen.length === 1 ? `${chosen[0].name} · ${formatBytes(chosen[0].size)}` : `${chosen.length} 张图片 · 共 ${formatBytes(chosen.reduce((sum, f) => sum + f.size, 0))}`;
    $('file-info').textContent = `${detected ? `已识别：${detected === 'pdf' ? 'PDF' : '图片'} · ` : ''}${info}`;
    renderImageOrder(); status(detected ? `已识别为${detected === 'pdf' ? ' PDF' : '图片'}，调整参数后点击开始压缩。` : '文件已就绪，调整参数后开始处理。', 'ready'); busy(false);
  } catch (error) {
    status(error.message + (files.length ? ' 已保留上次选择的文件和结果。' : ''), 'error');
    busy(false);
  }
  // The File objects are held by this page only; allow selecting the same file again.
  $('files').value = '';
}
function renderImageOrder() {
  $('image-order').replaceChildren();
  if (tool !== 'image-pdf') return;
  files.forEach((file, index) => {
    const row = document.createElement('li'), name = document.createElement('span');
    name.textContent = `${index + 1}. ${file.name}`; row.append(name);
    for (const [label, action, disabled] of [['上移', 'up', index === 0], ['下移', 'down', index === files.length - 1], ['移除', 'remove', false]]) {
      const button = document.createElement('button'); button.type = 'button'; button.className = 'ghost-button'; button.textContent = label; button.disabled = disabled;
      button.setAttribute('aria-label', `${label} ${file.name}`);
      button.addEventListener('click', () => {
        if (controller) return;
        resetResults();
        if (action === 'remove') files.splice(index, 1);
        else { const target = index + (action === 'up' ? -1 : 1); [files[index], files[target]] = [files[target], files[index]]; }
        renderImageOrder();
        $('file-info').textContent = files.length ? `${files.length} 张图片 · 按下方顺序生成 PDF` : '尚未选择文件';
        status(files.length ? '顺序已更新，点击开始转换生成 PDF。' : '请先选择图片。', files.length ? 'ready' : 'idle'); busy(false);
        // Rebuilding the list should keep keyboard users at the same position.
        const nextRow = $('image-order').children[Math.min(index, files.length - 1)];
        nextRow?.querySelector('button:not(:disabled)')?.focus({ preventScroll: true });
      });
      row.append(button);
    }
    $('image-order').append(row);
  });
}
function configureOptions() {
  const images = '.jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp';
  $('files').accept = tool === 'word-pdf' ? '.docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document' : tool === 'compress' ? `.pdf,application/pdf,${images}` : tool === 'pdf' ? '.pdf,application/pdf' : images;
  $('files').multiple = tool !== 'pdf' && tool !== 'word-pdf';
  $('pdf-options').hidden = tool !== 'pdf'; $('image-options').hidden = tool !== 'compress' || compressionType !== 'image';
  $('pdf-compress-options').hidden = tool !== 'compress' || compressionType !== 'pdf'; $('pdf-password-options').hidden = !isPdfInput();
  $('image-pdf-options').hidden = tool !== 'image-pdf'; $('zip').hidden = tool === 'word-pdf' || isPdfOutput() || tool === 'compress' && compressionType !== 'image';
  $('word-options').hidden = tool !== 'word-pdf'; $('word-print').hidden = tool !== 'word-pdf';
  $('resource-note').textContent = tool === 'word-pdf' ? '文档仅在本地隔离预览中处理，不加载远程图片或链接。刷新或关闭后清除；最多 200 个文档分页段，实际输出页数以打印预览为准。' : '文件与结果仅留在当前页面内存中，刷新或关闭后清除。每张输出最多 1600 万像素、最长边 8192 px，超过时等比例缩小。单批结果最多 160 MB。';
  $('file-hint').textContent = tool === 'word-pdf' ? 'Word 文档（.docx），每次一个，最大 25 MB' : tool === 'compress' ? '自动识别 PDF / JPG / PNG / WebP。每次一个 PDF（100 MB / 200 页）或一批图片（最多 30 张，单张 25 MB、每批 100 MB），请分开处理。' : tool === 'pdf' ? 'PDF 文件，最大 100 MB' : 'JPG / PNG / WebP，最多 30 张，单张 25 MB、每批 100 MB';
  $('start').textContent = tool === 'word-pdf' ? '生成预览' : tool === 'compress' ? '开始压缩' : '开始转换';
}
function configureTool(next) {
  if (!['pdf', 'compress', 'image-pdf', 'word-pdf'].includes(next) || controller || next === tool) return;
  tool = next; files = []; compressionType = null; resetResults(); $('password').value = ''; $('files').value = '';
  $('file-info').textContent = '尚未选择文件';
  configureOptions(); renderImageOrder();
  status('选择文件后即可开始。', 'idle'); busy(false);
}
function openTool(next) {
  if (!['pdf', 'compress', 'image-pdf', 'word-pdf'].includes(next) || controller && next !== tool) return;
  configureTool(next);
  $('home').hidden = true; $('detail').hidden = false;
  $('detail-title').textContent = toolNames[tool];
  $('detail-description').textContent = { pdf: '选择 PDF，按需导出页面图片。', compress: '选择 PDF、图片或证件照，自动识别类型并显示对应的压缩设置。', 'image-pdf': '调整图片顺序，每张一页，合并为一个 PDF。', 'word-pdf': '本地预览 DOCX，再通过打印窗口另存为 PDF。' }[tool];
  $('detail-title').focus();
}
function showToolHome() {
  $('detail').hidden = true; $('home').hidden = false;
  tools.find(button => button.dataset.wbTool === tool)?.focus();
}
async function convertPdf(signal) {
  const { openPdf, renderPdfPage, compressPdf } = await import('./workbench-pdf.js');
  signal.throwIfAborted(); status('正在读取 PDF…');
  const data = new Uint8Array(await files[0].arrayBuffer()); signal.throwIfAborted();
  loadingTask = openPdf(data, $('password').value); $('password').value = '';
  loadingTask.onProgress = ({ loaded, total }) => { if (!signal.aborted && total) status(`正在读取 PDF · ${Math.min(100, Math.round(loaded / total * 100))}%`); };
  const pdf = await loadingTask.promise; signal.throwIfAborted();
  if (tool === 'compress') {
    $('file-info').textContent = `${files[0].name} · 共 ${pdf.numPages} 页`;
    $('progress').max = pdf.numPages;
    status('正在压缩 PDF…');
    const item = await compressPdf(pdf, files[0], {
      preset: $('pdf-compression').value, signal,
      onRender: task => { renderTask = task; },
      onProgress: (done, total) => { $('progress').value = done; status(`正在压缩 PDF · ${done}/${total} 页`); }
    });
    signal.throwIfAborted();
    addResult({ ...item, name: item.unchanged ? files[0].name : `${safeStem(files[0].name)}_压缩.pdf` });
    return;
  }
  const input = $('pages').value.trim();
  if (!input && pdf.numPages > LIMITS.pages) throw new Error(`此 PDF 共 ${pdf.numPages} 页，请填写页码范围，每次最多 200 页。`);
  const pages = parsePages(input || `1-${pdf.numPages}`, pdf.numPages);
  $('file-info').textContent = `${files[0].name} · 共 ${pdf.numPages} 页 · 本次 ${pages.length} 页`;
  $('progress').max = pages.length;
  const type = $('pdf-format').value, dpi = Number($('dpi').value);
  for (const [index, number] of pages.entries()) {
    signal.throwIfAborted(); status(`正在转换第 ${number} 页 · ${index + 1}/${pages.length}`);
    const item = await renderPdfPage(pdf, number, { dpi, type, quality: .9, signal, onRender: task => { renderTask = task; } });
    signal.throwIfAborted();
    addResult({ ...item, name: `${safeStem(files[0].name)}_第${String(number).padStart(3, '0')}页.${type === 'image/png' ? 'png' : 'jpg'}` });
    $('progress').value = index + 1;
    await new Promise(resolve => setTimeout(resolve, 0));
  }
}
async function convertImages(signal) {
  validateImages(files); $('progress').max = files.length;
  const type = $('image-format').value, quality = Number($('quality').value) / 100, maxEdge = Number($('max-edge').value);
  let failed = 0;
  for (const [index, file] of files.entries()) {
    signal.throwIfAborted(); status(`正在处理 ${index + 1}/${files.length} · ${file.name}`);
    try {
      const item = await compressImage(file, { type, quality, maxEdge }); signal.throwIfAborted();
      if (outputBytes + item.blob.size > LIMITS.outputBytes) throw new Error('本批结果达到 160 MB，请分批处理。');
      const extension = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[type];
      addResult({ ...item, name: `${String(index + 1).padStart(2, '0')}_${safeStem(file.name)}_处理后.${extension}`, original: file });
    } catch (error) {
      if (signal.aborted) throw error;
      if (outputBytes >= LIMITS.outputBytes || /160 MB/.test(error.message)) throw error;
      failed++;
      const li = document.createElement('li'); li.textContent = `${file.name}：无法处理，请确认图片完整且格式受支持。${error.message.includes('像素') ? error.message : ''}`; $('errors').append(li);
    }
    $('progress').value = index + 1; await new Promise(resolve => setTimeout(resolve, 0));
  }
  return failed;
}
async function convertImagesToPdf(signal) {
  $('progress').max = files.length;
  status('正在生成 PDF…');
  const item = await makeImagePdf(files, {
    pageSize: $('pdf-page-size').value, quality: Number($('pdf-image-quality').value), signal,
    onProgress: (done, total) => { $('progress').value = done; status(`正在生成 PDF · ${done}/${total}`); }
  });
  signal.throwIfAborted();
  addResult({ ...item, name: `${safeStem(files[0].name)}${files.length > 1 ? '_合并' : ''}.pdf` });
}
async function convertWord(signal) {
  status('正在本地排版 Word 文档…'); $('progress').max = 1;
  const { previewWord } = await import('./workbench-word.js'); signal.throwIfAborted();
  $('word-preview').hidden = false;
  const preview = await previewWord(files[0], $('word-preview'), { signal, name: safeStem(files[0].name) });
  if (signal.aborted) { preview.dispose(); signal.throwIfAborted(); }
  wordPreview = preview; $('empty').hidden = true; $('progress').value = 1;
  $('total').textContent = '预览已就绪 · 导出时选择「另存为 PDF」';
}
$('form').addEventListener('submit', async event => {
  event.preventDefault(); if (controller) return;
  if (!files.length) { status('请先选择文件。', 'error'); $('files').focus(); revealStatus(); return; }
  resetResults(); controller = new AbortController(); const { signal } = controller; busy(true);
  revealStatus();
  try {
    const failed = tool === 'word-pdf' ? (await convertWord(signal), 0) : isPdfInput() ? (await convertPdf(signal), 0) : tool === 'image-pdf' ? (await convertImagesToPdf(signal), 0) : await convertImages(signal);
    signal.throwIfAborted();
    if (tool === 'word-pdf') status('Word 预览已就绪。请检查排版，点击「导出 PDF」并在打印窗口选择「另存为 PDF」。', 'success');
    else if (results[0]?.unchanged) status('未能缩小此 PDF，已保留原文件供下载。可选择更强压缩后重试。', 'warning');
    else if (failed && !results.length) status(`处理失败 · ${failed} 个失败，请检查结果区的文件列表后重试。`, 'error');
    else if (failed) status(`部分完成 · ${results.length} 个可下载，${failed} 个失败，详见结果区。`, 'warning');
    else status(`处理完成 · ${results.length} 个结果，可预览或下载。`, 'success');
  } catch (error) {
    if (signal.aborted) status(tool === 'word-pdf' || isPdfOutput() ? '已取消，未生成 PDF。可调整参数后重试。' :
      results.length ? `已取消 · 保留 ${results.length} 个已完成结果，可继续下载。` : '已取消，尚未生成结果。', 'cancelled');
    else if (error.name === 'PasswordException') status('此 PDF 需要密码，或密码不正确。请输入密码后重试。', 'error');
    else if (isPdfInput() && ['InvalidPDFException', 'UnknownErrorException', 'MissingPDFException'].includes(error.name)) status('无法读取此 PDF，请确认文件完整且格式受支持。', 'error');
    else status(`处理失败：${error.message} ${tool === 'word-pdf' ? '未生成预览，请重新选择文件或重试。' : isPdfOutput() ? '未生成 PDF，请调整文件或参数后重试。' : results.length ? '已完成结果可继续下载。' : '请检查文件或参数后重试。'}`, 'error');
  } finally {
    $('password').value = ''; renderTask = null;
    if (loadingTask) { try { await loadingTask.destroy(); } catch {} loadingTask = null; }
    controller = null; busy(false); revealStatus();
  }
});
$('word-print').addEventListener('click', () => {
  if (controller || !wordPreview) return;
  wordPreview.print(); status('已请求打开打印窗口，请选择「另存为 PDF」，检查分页后保存。取消打印可再次导出。', 'ready');
});
$('cancel').addEventListener('click', () => {
  controller?.abort(); renderTask?.cancel();
  if (loadingTask) void loadingTask.destroy().catch(() => {});
  status('正在取消，等待当前操作结束…'); $('cancel').disabled = true;
});
$('zip').addEventListener('click', async () => {
  if (controller || !results.length) return;
  controller = new AbortController(); const { signal } = controller; busy(true);
  try {
    $('progress').max = results.length; $('progress').value = 0;
    const blob = await makeZip(results, { signal, onProgress: (done, total) => { status(`正在打包 ${done}/${total}…`); $('progress').value = done; } });
    signal.throwIfAborted(); download(blob, tool === 'pdf' ? 'OfferRich_PDF图片.zip' : 'OfferRich_压缩图片.zip'); status('已生成 ZIP，下载已发起。', 'success');
  } catch (error) { status(signal.aborted ? '已取消打包，处理结果仍可下载。' : `打包失败：${error.message}`, signal.aborted ? 'cancelled' : 'error'); }
  finally { controller = null; busy(false); }
});
$('clear').addEventListener('click', () => {
  if (controller) return;
  files = []; compressionType = null; resetResults(); configureOptions(); renderImageOrder(); $('password').value = ''; $('files').value = ''; $('file-info').textContent = '尚未选择文件'; status('已清空文件和结果。', 'idle'); busy(false);
});
$('files').addEventListener('change', event => { if (event.target.files.length) setFiles([...event.target.files]); });
for (const name of ['dragenter', 'dragover']) $('drop').addEventListener(name, event => { event.preventDefault(); if (!controller) $('drop').classList.add('is-dragging'); });
$('drop').addEventListener('dragleave', () => $('drop').classList.remove('is-dragging'));
$('drop').addEventListener('drop', event => { event.preventDefault(); $('drop').classList.remove('is-dragging'); setFiles([...event.dataTransfer.files]); });
// Avoid navigating away from the extension when a file is dropped outside the picker.
const workbench = document.getElementById('view-workbench');
workbench.addEventListener('dragover', event => event.preventDefault()); workbench.addEventListener('drop', event => event.preventDefault());
tools.forEach(button => button.addEventListener('click', () => openTool(button.dataset.wbTool)));
$('back').addEventListener('click', showToolHome);
$('quality').addEventListener('input', () => { $('quality-value').value = `${$('quality').value}%`; });
$('image-format').addEventListener('change', () => {
  const png = $('image-format').value === 'image/png'; $('quality').disabled = png;
  $('format-hint').textContent = png ? 'PNG 为无损编码，质量滑块不生效。可通过缩小尺寸减小文件，结果也可能比原文件更大。' : 'JPG / WebP 为有损压缩。JPG 会把透明背景变为白色；压缩后不一定更小。';
});
window.addEventListener('pagehide', () => {
  wordPreview?.dispose(); wordPreview = null;
  controller?.abort(); renderTask?.cancel(); if (loadingTask) void loadingTask.destroy().catch(() => {});
  revokePreview(); downloadUrls.forEach(url => URL.revokeObjectURL(url)); downloadUrls.clear(); files = []; results = []; $('password').value = '';
});
busy(false);
