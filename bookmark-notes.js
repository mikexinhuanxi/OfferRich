(() => {
if (globalThis.OfferBookmarkNotes) return;

const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
const MAX_NOTE_IMAGE_BYTES = 4 * 1024 * 1024;
const MAX_IMAGES = 20;
const editors = new WeakMap();
const escape = value => String(value ?? "").replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
const normalizeImages = value => globalThis.OfferCompanyBookmarks.normalizeNoteImages(value);

function usedImages(note, images) {
  const ids = new Set([...String(note).matchAll(/!\[[^\]\n]*\]\(note-image:([a-zA-Z0-9_-]{1,80})\)/g)].map(match => match[1]));
  return Object.fromEntries(Object.entries(normalizeImages(images)).filter(([id]) => ids.has(id)));
}

function safeLink(value) {
  try {
    const url = new URL(value);
    return ["https:", "http:", "mailto:"].includes(url.protocol) && !url.username && !url.password ? url.href : "";
  } catch { return ""; }
}

// A deliberately small Markdown subset. HTML is always text; images are local only.
function inline(text, images, depth = 0) {
  if (depth > 4) return escape(text);
  const tokens = /`([^`\n]+)`|!\[([^\]\n]*)\]\(([^\s)]+)\)|\[([^\]\n]+)\]\(([^\s)]+)\)|\*\*([^*\n]+)\*\*|\*([^*\n]+)\*|~~([^~\n]+)~~/g;
  let output = "";
  let last = 0;
  for (const match of text.matchAll(tokens)) {
    output += escape(text.slice(last, match.index));
    if (match[1] !== undefined) output += `<code>${escape(match[1])}</code>`;
    else if (match[2] !== undefined) {
      const id = match[3].startsWith("note-image:") ? match[3].slice(11) : "";
      output += id && Object.hasOwn(images, id)
        ? `<img src="${escape(images[id])}" alt="${escape(match[2])}" loading="lazy" draggable="false" />`
        : `<span class="note-image-missing">${escape(match[0])}</span>`;
    } else if (match[4] !== undefined) {
      const href = safeLink(match[5]);
      output += href ? `<a href="${escape(href)}" target="_blank" rel="noopener noreferrer">${inline(match[4], images, depth + 1)}</a>` : escape(match[0]);
    } else {
      const tag = match[6] !== undefined ? "strong" : match[7] !== undefined ? "em" : "del";
      output += `<${tag}>${inline(match[6] ?? match[7] ?? match[8], images, depth + 1)}</${tag}>`;
    }
    last = match.index + match[0].length;
  }
  return output + escape(text.slice(last));
}

function render(note, rawImages = {}) {
  const images = normalizeImages(rawImages);
  const lines = String(note ?? "").split(/\r\n|\r|\n/);
  const html = [];
  let code = null;
  let fence = "";
  let list = "";
  const closeList = () => { if (list) { html.push(`</${list}>`); list = ""; } };
  for (const line of lines) {
    const marker = line.match(/^\s*(`{3,}|~{3,})/);
    if (code) {
      if (marker && marker[1][0] === fence[0] && marker[1].length >= fence.length) {
        html.push(`<pre><code>${escape(code.join("\n"))}</code></pre>`); code = null;
      } else code.push(line);
      continue;
    }
    if (marker) { closeList(); code = []; fence = marker[1]; continue; }
    const heading = line.match(/^(#{1,6}) (.*)$/);
    const bullet = line.match(/^\s*(?:([-+*])|\d+\.) (.*)$/);
    const quote = line.match(/^> ?(.*)$/);
    if (bullet) {
      const tag = bullet[1] ? "ul" : "ol";
      if (list !== tag) { closeList(); html.push(`<${tag}>`); list = tag; }
      html.push(`<li>${inline(bullet[2], images)}</li>`);
    } else {
      closeList();
      if (heading) html.push(`<h${heading[1].length}>${inline(heading[2], images)}</h${heading[1].length}>`);
      else if (quote) html.push(`<blockquote>${inline(quote[1], images)}</blockquote>`);
      else html.push(`<div class="note-line">${line ? inline(line, images) : "<br>"}</div>`);
    }
  }
  closeList();
  if (code) html.push(`<pre><code>${escape(code.join("\n"))}</code></pre>`);
  return html.join("");
}

function stateFor(textarea) {
  if (!editors.has(textarea)) editors.set(textarea, { images: {}, revision: 0, pending: false });
  return editors.get(textarea);
}

function status(state, text, error = false) {
  if (!state.status) return;
  state.status.textContent = text;
  state.status.classList.toggle("note-error", error);
}

function showPreview(textarea, previewing) {
  const state = stateFor(textarea);
  if (!state.preview) return;
  state.preview.hidden = !state.split && !previewing;
  textarea.hidden = !state.split && previewing;
  if (!state.split) {
    state.editButton.setAttribute("aria-pressed", String(!previewing));
    state.previewButton.setAttribute("aria-pressed", String(previewing));
  }
  if (state.split || previewing) state.preview.innerHTML = textarea.value ? render(textarea.value, state.images) : '<span class="note-empty">暂无备注</span>';
}

function reset(textarea, bookmark = {}) {
  const state = stateFor(textarea);
  state.revision++;
  state.pending = false;
  state.images = normalizeImages(bookmark.noteImages);
  textarea.value = String(bookmark.note ?? "");
  if (state.preview) state.preview.innerHTML = "";
  status(state, "");
  showPreview(textarea, false);
}

function read(textarea) {
  const state = stateFor(textarea);
  if (state.pending) throw new Error("图片正在读取，请稍后保存。");
  return { note: textarea.value, noteImages: usedImages(textarea.value, state.images) };
}

function imageBytes(dataUrl) {
  const base64 = dataUrl.slice(dataUrl.indexOf(",") + 1);
  return base64.length * 3 / 4 - (base64.endsWith("==") ? 2 : base64.endsWith("=") ? 1 : 0);
}

function readImage(file) {
  if (!/^image\/(png|jpeg|gif|webp)$/i.test(file.type)) throw new Error("请粘贴 PNG、JPG、GIF 或 WebP 图片。");
  if (!file.size || file.size > MAX_IMAGE_BYTES) throw new Error("每张图片最大 2 MB，请缩小后重新粘贴。");
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("图片读取失败，请重新粘贴。"));
    reader.onabort = reader.onerror;
    reader.onload = () => {
      const data = String(reader.result);
      try {
        const header = atob(data.slice(data.indexOf(",") + 1).slice(0, 32));
        const valid = data.startsWith("data:image/png;") ? header.startsWith("\x89PNG\r\n\x1a\n")
          : data.startsWith("data:image/jpeg;") ? header.startsWith("\xff\xd8\xff")
          : data.startsWith("data:image/gif;") ? /^GIF8[79]a/.test(header)
          : data.startsWith("data:image/webp;") && header.startsWith("RIFF") && header.slice(8, 12) === "WEBP";
        if (!normalizeImages({ image: data }).image || !valid || imageBytes(data) > MAX_IMAGE_BYTES) throw new Error();
        resolve(data);
      } catch { reject(new Error("图片格式无效，请重新粘贴。")); }
    };
    reader.readAsDataURL(file);
  });
}

async function pasteImages(textarea, files) {
  const state = stateFor(textarea);
  if (state.pending) { status(state, "上一批图片正在读取，请稍后再粘贴。", true); return; }
  const revision = state.revision;
  const before = textarea.value;
  const start = textarea.selectionStart ?? before.length;
  const end = textarea.selectionEnd ?? start;
  state.pending = true;
  status(state, "正在读取图片…");
  try {
    const images = usedImages(before, state.images);
    if (Object.keys(images).length + files.length > MAX_IMAGES) throw new Error("每条备注最多 20 张图片，请先移除不需要的图片。");
    const dataUrls = await Promise.all(files.map(readImage));
    const total = [...Object.values(images), ...dataUrls].reduce((sum, data) => sum + imageBytes(data), 0);
    if (total > MAX_NOTE_IMAGE_BYTES) throw new Error("每条备注的图片合计最大 4 MB，请先缩小或移除图片。");
    // An edit, reset, closed drawer or different record must never receive a late paste.
    if (revision !== state.revision || !textarea.isConnected) return;
    if (textarea.value !== before) { status(state, "文字已变化，请在需要的位置重新粘贴图片。", true); return; }
    const insert = dataUrls.map(data => {
      const id = `img_${crypto.randomUUID()}`;
      images[id] = data;
      return `![图片](note-image:${id})`;
    }).join("\n");
    state.images = images;
    textarea.setRangeText(insert, start, end, "end");
    textarea.dispatchEvent(new Event("input", { bubbles: true }));
    status(state, `已插入 ${files.length} 张图片，${state.split ? "已同步预览" : "可切换预览"}；保存记录后保留。`);
  } catch (error) {
    if (revision === state.revision) status(state, error.message || "粘贴图片失败，请重试。", true);
  } finally {
    if (revision === state.revision) state.pending = false;
  }
}

function mount(textarea, { layout = "tabs" } = {}) {
  const state = stateFor(textarea);
  if (state.preview) return;
  const doc = textarea.ownerDocument;
  const tree = textarea.getRootNode();
  const styleRoot = tree.head || tree;
  if (!styleRoot.querySelector("[data-bookmark-note-styles]")) {
    const style = doc.createElement("style");
    style.setAttribute("data-bookmark-note-styles", "");
    style.textContent = css;
    styleRoot.append(style);
  }
  const editor = doc.createElement("div");
  state.split = layout === "split";
  editor.className = state.split ? "bookmark-note-editor bookmark-note-split" : "bookmark-note-editor";
  textarea.before(editor);
  const preview = doc.createElement("div");
  preview.className = "bookmark-note-preview";
  preview.hidden = true;
  preview.setAttribute("aria-label", "备注预览");
  Object.assign(state, { preview });
  if (state.split) {
    const workspace = doc.createElement("div");
    workspace.className = "note-workspace";
    const editPane = doc.createElement("div");
    editPane.className = "note-pane";
    const previewPane = doc.createElement("div");
    previewPane.className = "note-pane";
    const editHeading = doc.createElement("div");
    editHeading.className = "note-pane-heading";
    editHeading.textContent = "编辑";
    const previewHeading = doc.createElement("div");
    previewHeading.className = "note-pane-heading";
    previewHeading.textContent = "实时预览";
    preview.setAttribute("role", "region");
    preview.setAttribute("tabindex", "0");
    editPane.append(editHeading, textarea);
    previewPane.append(previewHeading, preview);
    workspace.append(editPane, previewPane);
    editor.append(workspace);
    textarea.addEventListener("input", () => showPreview(textarea, true));
    showPreview(textarea, true);
  } else {
    const toolbar = doc.createElement("div");
    toolbar.className = "note-toolbar";
    toolbar.innerHTML = '<button type="button" aria-pressed="true">编辑</button><button type="button" aria-pressed="false">预览</button>';
    const [editButton, previewButton] = toolbar.querySelectorAll("button");
    Object.assign(state, { editButton, previewButton });
    editor.append(toolbar, textarea, preview);
    editButton.addEventListener("click", () => { showPreview(textarea, false); textarea.focus(); });
    previewButton.addEventListener("click", () => showPreview(textarea, true));
  }
  const hint = doc.createElement("small");
  hint.className = "note-hint";
  hint.textContent = "支持 Markdown、换行和直接粘贴图片；图片仅保存在本机。单张 ≤2 MB，合计 ≤4 MB，最多 20 张。";
  const message = doc.createElement("small");
  message.className = "note-status";
  message.setAttribute("role", "status");
  editor.append(hint, message);
  state.status = message;
  textarea.addEventListener("paste", event => {
    const items = [...(event.clipboardData?.items || [])];
    const imageItems = items.filter(item => item.kind === "file" && item.type.startsWith("image/"));
    const files = imageItems.map(item => item.getAsFile()).filter(Boolean);
    if (!imageItems.length) files.push(...[...(event.clipboardData?.files || [])].filter(file => file.type.startsWith("image/")));
    if (!imageItems.length && !files.length) return; // Plain text is handled verbatim by the textarea.
    event.preventDefault();
    event.stopPropagation();
    if (!files.length) { status(state, "无法读取剪贴板图片，请重新复制后粘贴。", true); return; }
    void pasteImages(textarea, files);
  });
}

const css = `
.bookmark-note-editor{display:grid;gap:7px;min-width:0;font-weight:400}
.bookmark-note-editor [hidden]{display:none!important}
.note-toolbar{display:flex;gap:5px}
.note-toolbar button{padding:4px 12px;border:1px solid #d7deea;border-radius:6px;background:#fff;color:#475467;font:inherit;cursor:pointer}
.note-toolbar button[aria-pressed="true"]{color:#3157d5;background:#eef2ff;border-color:#aebff2}
.bookmark-note-editor textarea{display:block;width:100%;min-height:100px;max-height:320px;resize:vertical;padding:10px;border:1px solid #d7deea;border-radius:8px;background:#fff;color:#172033;font:inherit;line-height:1.6;white-space:pre-wrap;tab-size:4}
.bookmark-note-editor textarea:focus{outline:2px solid #9db1f2;outline-offset:1px}
.note-hint,.note-status{color:#667085;font-size:11px;line-height:1.5}
.note-status:empty{display:none}.note-error{color:#b42318}
.bookmark-note-preview{min-width:0;max-height:320px;overflow:auto;padding:10px;border:1px solid #e0e6ef;border-radius:8px;color:#344054;background:#fafbfe;font-size:13px;line-height:1.65;overflow-wrap:anywhere;font-weight:400}
.bookmark-note-preview .note-line,.bookmark-note-preview li,.bookmark-note-preview blockquote{white-space:pre-wrap;tab-size:4;min-height:1.65em}
.bookmark-note-preview img{display:block;max-width:100%;height:auto;max-height:300px;object-fit:contain;margin:6px 0}
.bookmark-note-preview pre{white-space:pre-wrap;margin:6px 0;padding:8px;background:#edf0f6;border-radius:5px}
.bookmark-note-preview code{font-family:ui-monospace,monospace;background:#edf0f6;border-radius:3px;padding:1px 3px}
.bookmark-note-preview h1,.bookmark-note-preview h2,.bookmark-note-preview h3,.bookmark-note-preview h4,.bookmark-note-preview h5,.bookmark-note-preview h6{margin:8px 0 4px;font-weight:700;line-height:1.4}
.bookmark-note-preview h1{font-size:1.6em}.bookmark-note-preview h2{font-size:1.4em}.bookmark-note-preview h3{font-size:1.2em}
.bookmark-note-preview ul,.bookmark-note-preview ol{margin:4px 0;padding-left:24px}
.bookmark-note-preview blockquote{margin:4px 0;padding-left:10px;border-left:3px solid #c9d4ec;color:#667085}
.bookmark-note-preview a{color:#3157d5;text-decoration:underline}.note-empty,.note-image-missing{color:#8b6470}
`;

globalThis.OfferBookmarkNotes = Object.freeze({ mount, reset, read, render, css, pasteImages, usedImages, MAX_IMAGE_BYTES, MAX_NOTE_IMAGE_BYTES });
})();
