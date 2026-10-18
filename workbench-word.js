// Word content is rendered in an opaque-origin sandbox without extension APIs.
export function previewWord(file, container, { signal, name = 'Word文档' } = {}) {
  signal?.throwIfAborted();
  return new Promise((resolve, reject) => {
    const frame = document.createElement('iframe');
    const job = crypto.randomUUID(); let settled = false;
    frame.className = 'wb-word-frame'; frame.title = 'Word 文档预览';
    frame.setAttribute('sandbox', 'allow-scripts allow-modals');
    frame.setAttribute('referrerpolicy', 'no-referrer');
    const timer = setTimeout(() => fail(new Error('Word 预览超时，请取消后精简文档或重试。')), 90_000);
    function cleanup() { clearTimeout(timer); window.removeEventListener('message', receive); signal?.removeEventListener('abort', abort); }
    function fail(error) { if (settled) return; settled = true; cleanup(); frame.remove(); reject(error); }
    function abort() { fail(new DOMException('已取消', 'AbortError')); }
    function receive(event) {
      if (event.source !== frame.contentWindow || event.data?.channel !== 'offerrich-word' || event.data.job !== job) return;
      if (event.data.type === 'error') fail(new Error(/^(文档内部文件过多|文档解压后过大|文档分页段超过|此文档含)/.test(event.data.reason || '') ? event.data.reason : '无法预览此 Word 文档，请确认文件完整、未加密，并尝试用 Word / WPS 另存为 DOCX。'));
      if (event.data.type === 'ready') {
        settled = true; cleanup();
        resolve({
          print() { frame.contentWindow?.postMessage({ channel: 'offerrich-word', type: 'print', job }, '*'); },
          dispose() { frame.remove(); }
        });
      }
    }
    window.addEventListener('message', receive); signal?.addEventListener('abort', abort, { once: true });
    frame.addEventListener('load', async () => {
      try {
        const data = await file.arrayBuffer(); signal?.throwIfAborted();
        if (!settled) frame.contentWindow.postMessage({ channel: 'offerrich-word', type: 'render', job, name, data }, '*', [data]);
      } catch (error) { fail(error); }
    }, { once: true });
    frame.src = 'workbench-word-preview.html'; container.replaceChildren(frame);
  });
}
