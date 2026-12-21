/* Runs only in the manifest sandbox. No chrome APIs, network or storage. */
(() => {
  const content = document.getElementById('word-document');
  let currentJob = null, ready = false;
  // 只缩放屏幕展示。读取原始布局宽度，不改变 DOCX 页尺寸与打印分页。
  function fitPreview(pages) {
    const toolbar = document.getElementById('word-toolbar');
    const button = document.getElementById('word-zoom');
    const width = Math.max(...pages.map(page => page.offsetWidth)) + 36;
    let fit = true;
    function updateScale() {
      const ratio = Math.min(1, document.documentElement.clientWidth / width);
      toolbar.hidden = ratio >= 1;
      content.style.setProperty('--word-scale', String(fit ? ratio : 1));
      button.textContent = fit ? '原始大小' : '适应宽度';
    }
    button.addEventListener('click', () => { fit = !fit; updateScale(); });
    window.addEventListener('resize', updateScale);
    updateScale();
  }
  const reply = type => parent.postMessage({ channel: 'offerrich-word', type, job: currentJob }, '*');
  window.addEventListener('message', async event => {
    if (event.source !== parent || event.data?.channel !== 'offerrich-word') return;
    const { type, job, data, name } = event.data;
    if (type === 'print' && ready && job === currentJob) { window.print(); return; }
    if (type !== 'render' || currentJob || typeof job !== 'string' || !(data instanceof ArrayBuffer)) return;
    currentJob = job;
    try {
      OfferWordCore.inspectPackage(data);
      const zip = await JSZip.loadAsync(data);
      const mainXml = new DOMParser().parseFromString(await zip.file('word/document.xml').async('string'), 'application/xml');
      if (mainXml.querySelector('parsererror')) throw new Error('Invalid document XML');
      if (mainXml.getElementsByTagNameNS('*', 'altChunk').length) throw new Error('此文档含 HTML 内容块，请用 Word / WPS 导出 PDF。');
      // Remove external relationships before parsing. AltChunk HTML and embedded
      // objects are not supported. CSP independently blocks remote resources.
      for (const entry of Object.values(zip.files)) {
        if (!entry.name.endsWith('.rels')) continue;
        const xml = new DOMParser().parseFromString(await entry.async('string'), 'application/xml');
        if (xml.querySelector('parsererror')) throw new Error('Invalid relationships');
        for (const rel of [...xml.getElementsByTagNameNS('*', 'Relationship')]) {
          if ((rel.getAttribute('TargetMode') || '').toLowerCase() === 'external') rel.remove();
        }
        zip.file(entry.name, new XMLSerializer().serializeToString(xml));
      }
      const sanitized = await zip.generateAsync({ type: 'arraybuffer', compression: 'STORE' });
      await docx.renderAsync(sanitized, content, document.getElementById('word-styles'), {
        breakPages: true, ignoreLastRenderedPageBreak: false, hideWrapperOnPrint: true,
        useBase64URL: true, renderAltChunks: false, renderComments: false, renderChanges: false
      });
      // Disable all document navigation, including javascript: and custom URLs.
      for (const link of content.querySelectorAll('a')) { link.removeAttribute('href'); link.removeAttribute('target'); }
      for (const node of content.querySelectorAll('script, iframe, object, embed, form')) node.remove();
      const pages = [...content.querySelectorAll('section.docx')];
      if (!pages.length) throw new Error('Empty document');
      if (pages.length > OfferWordCore.LIMITS.pages) throw new Error('文档分页段超过 200 个，请拆分后重试。');
      const rules = [];
      pages.forEach((page, index) => {
        const width = page.style.width, height = page.style.minHeight;
        if (/^\d+(\.\d+)?pt$/.test(width) && /^\d+(\.\d+)?pt$/.test(height)) {
          page.style.page = `word-page-${index}`;
          rules.push(`@page word-page-${index} { size: ${width} ${height}; margin: 0; }`);
        }
      });
      document.getElementById('word-print-pages').textContent = rules.join('\n');
      await document.fonts.ready;
      await Promise.all([...content.querySelectorAll('img')].map(img => img.decode()));
      fitPreview(pages);
      document.title = typeof name === 'string' ? name.slice(0, 120) : 'Word文档';
      document.getElementById('word-loading').hidden = true; ready = true; reply('ready');
    } catch (error) {
      content.replaceChildren(); document.getElementById('word-styles').replaceChildren();
      document.getElementById('word-loading').textContent = '文档无法预览，请重新选择普通 DOCX 文件。';
      parent.postMessage({ channel: 'offerrich-word', type: 'error', job: currentJob,
        // Only report our fixed resource/format messages, never document contents.
        reason: /^(文档内部文件过多|文档解压后过大|文档分页段超过|此文档含)/.test(error.message) ? error.message : '' }, '*');
    }
  });
})();
