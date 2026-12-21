(() => {
if (globalThis.OfferInterviewFlow) return;
const { normalizeInterviewFlow, INTERVIEW_STATUS_OPTIONS: statuses } = globalThis.OfferCompanyBookmarks;
const mounted = new WeakMap();
let nextInstance = 0;
const W = 236, H = 120;
const PORTS = { top: [0, -1, "上"], right: [1, 0, "右"], bottom: [0, 1, "下"], left: [-1, 0, "左"] };
const escape = value => String(value ?? "").replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
const statusLabel = value => statuses.find(option => option.value === value)?.label || "待安排";
const id = () => `round_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 11)}`;

function addNode(flow, title = "新面试") {
  if (flow.nodes.length >= 50) throw new Error("每个岗位最多记录 50 个面试节点。");
  const node = { id: id(), title, status: "pending", scheduledAt: "", note: "", x: 60 + flow.nodes.length % 3 * 280, y: 60 + Math.floor(flow.nodes.length / 3) * 180 };
  return { nodes: [...flow.nodes, node], edges: [...flow.edges] };
}

function connect(flow, from, to, fromPort = "", toPort = "") {
  if (from === to) throw new Error("请选择另一个面试节点作为后续节点。");
  if (!flow.nodes.some(node => node.id === from) || !flow.nodes.some(node => node.id === to)) throw new Error("面试节点已不存在，请重新选择。");
  if (flow.edges.some(edge => edge.from === from && edge.to === to)) throw new Error("这两个节点之间已经有这条连线。");
  if (flow.edges.length >= 200) throw new Error("每个流程最多保留 200 条连线。");
  return { nodes: [...flow.nodes], edges: [...flow.edges, { from, to, ...(Object.hasOwn(PORTS, fromPort) ? { fromPort } : {}), ...(Object.hasOwn(PORTS, toPort) ? { toPort } : {}) }] };
}

function removeNode(flow, nodeId) {
  return { nodes: flow.nodes.filter(node => node.id !== nodeId), edges: flow.edges.filter(edge => edge.from !== nodeId && edge.to !== nodeId) };
}

function layout(flow) {
  const indegree = new Map(flow.nodes.map(node => [node.id, 0]));
  flow.edges.forEach(edge => indegree.set(edge.to, indegree.get(edge.to) + 1));
  const levels = new Map(flow.nodes.map(node => [node.id, 0]));
  const queue = flow.nodes.filter(node => !indegree.get(node.id)).map(node => node.id);
  const visited = new Set();
  for (let i = 0; i < queue.length; i++) {
    const current = queue[i]; visited.add(current);
    flow.edges.filter(edge => edge.from === current).forEach(edge => {
      levels.set(edge.to, Math.max(levels.get(edge.to), levels.get(current) + 1));
      indegree.set(edge.to, indegree.get(edge.to) - 1);
      if (!indegree.get(edge.to)) queue.push(edge.to);
    });
  }
  let tail = Math.max(0, ...levels.values()) + 1;
  flow.nodes.filter(node => !visited.has(node.id)).forEach(node => levels.set(node.id, tail++));
  const rows = new Map();
  flow.nodes.forEach(node => { const level = levels.get(node.id); if (!rows.has(level)) rows.set(level, []); rows.get(level).push(node.id); });
  const tops = new Map(); let top = 50;
  [...rows.keys()].sort((a, b) => a - b).forEach(level => { tops.set(level, top); top += Math.ceil(rows.get(level).length / 3) * 180; });
  return { nodes: flow.nodes.map(node => {
    const row = rows.get(levels.get(node.id));
    const index = row.indexOf(node.id);
    return { ...node, x: 60 + index % 3 * 280, y: tops.get(levels.get(node.id)) + Math.floor(index / 3) * 180 };
  }), edges: [...flow.edges] };
}

function template(kind) {
  let flow = { nodes: [], edges: [] };
  const titles = kind === "technical" ? ["技术一面", "技术二面", "HR 面"] : ["一面", "二面", "HR 面"];
  titles.forEach(title => { flow = addNode(flow, title); });
  flow.edges = flow.nodes.slice(1).map((node, index) => ({ from: flow.nodes[index].id, to: node.id }));
  return flow;
}

function sideToward(node, point) {
  const dx = point.x - node.x - W / 2, dy = point.y - node.y - H / 2;
  return Math.abs(dx) > Math.abs(dy) ? dx >= 0 ? "right" : "left" : dy >= 0 ? "bottom" : "top";
}

function anchor(node, side) {
  const [dx, dy] = PORTS[side];
  return { x: node.x + W / 2 + dx * W / 2, y: node.y + H / 2 + dy * H / 2, dx, dy };
}

function curve(start, end) {
  const bend = Math.max(50, Math.min(180, (Math.abs(end.x - start.x) + Math.abs(end.y - start.y)) / 2));
  return `M ${start.x} ${start.y} C ${start.x + start.dx * bend} ${start.y + start.dy * bend}, ${end.x + end.dx * bend} ${end.y + end.dy * bend}, ${end.x} ${end.y}`;
}

function path(from, to, fromPort, toPort) {
  const start = anchor(from, fromPort || sideToward(from, { x: to.x + W / 2, y: to.y + H / 2 }));
  return curve(start, anchor(to, toPort || sideToward(to, start)));
}

// 画布至少铺满视口，只有节点超出时才扩展滚动范围。重绘和拖动共用同一边距。
function canvasSize(nodes) {
  return {
    width: Math.max(...nodes.map(node => node.x + W + 60)),
    height: Math.max(...nodes.map(node => node.y + H + 60))
  };
}

function graphMarkup(flow, selected = "", marker = "interview-arrow", connecting = "") {
  flow = normalizeInterviewFlow(flow);
  if (!flow.nodes.length) return `<div class="interview-flow-empty">
    <svg viewBox="0 0 114 52" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
      <path d="M26 26h17m0 0V12h32M43 26v14h32" stroke-linejoin="round"/>
      <rect x="2" y="17" width="26" height="18" rx="5" fill="currentColor"/>
      <rect x="75" y="3" width="36" height="18" rx="5"/><rect x="75" y="31" width="36" height="18" rx="5"/>
    </svg>
    <h4>创建面试流程</h4>
    <p>点击「添加节点」记录第一轮面试，或选择模板后再调整。</p>
    <div><button class="ghost-button" type="button" data-flow-template="rounds">一面 → 二面 → HR 面</button>
      <button class="ghost-button" type="button" data-flow-template="technical">技术一面 → 技术二面 → HR 面</button></div>
  </div>`;
  const { width, height } = canvasSize(flow.nodes);
  const byId = new Map(flow.nodes.map(node => [node.id, node]));
  const edges = flow.edges.filter(edge => byId.has(edge.from) && byId.has(edge.to)).map(edge => {
    const from = byId.get(edge.from), to = byId.get(edge.to);
    const d = path(from, to, edge.fromPort, edge.toPort);
    const label = `删除从${from.title}到${to.title}的连线`;
    return `<g class="interview-flow-edge" data-flow-edge-delete data-flow-from="${escape(edge.from)}" data-flow-to="${escape(edge.to)}" role="button" tabindex="0" aria-label="${escape(label)}"><title>${escape(label)}（点击删除）</title><path data-flow-edge d="${d}" marker-end="url(#${marker})" /><path class="interview-flow-edge-hit" d="${d}" /></g>`;
  }).join("");
  const nodes = flow.nodes.map(node => `<div class="interview-flow-node${node.id === selected ? " is-selected" : ""}${node.id === connecting ? " is-connecting" : ""}" data-flow-node="${escape(node.id)}" style="left:${node.x}px;top:${node.y}px" role="group" aria-label="${escape(node.title)}">
    <button class="interview-flow-select" type="button" data-flow-select="${escape(node.id)}" aria-pressed="${node.id === selected}" aria-label="${escape(node.title)}，点击编辑，拖动或用方向键移动"><span class="interview-status status-${node.status}">${statusLabel(node.status)}</span><strong title="${escape(node.title)}">${escape(node.title)}</strong><small>${node.scheduledAt ? escape(node.scheduledAt.replace("T", " ")) : "时间待安排"}</small></button>
    ${Object.entries(PORTS).map(([side, [, , label]]) => `<button class="interview-flow-port port-${side}" type="button" data-flow-port="${side}" data-flow-source="${escape(node.id)}" aria-label="从${escape(node.title)}${label}侧连接节点" title="点击连接另一个节点"></button>`).join("")}</div>`).join("");
  return `<div class="interview-flow-canvas${connecting ? " is-linking" : ""}" style="width:${width}px;height:${height}px"><svg class="interview-flow-lines" width="${width}" height="${height}" role="group" aria-label="面试连线"><defs><marker id="${marker}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M 0 1 L 9 5 L 0 9 z" /></marker></defs>${edges}<path class="interview-flow-preview" data-flow-preview visibility="hidden" marker-end="url(#${marker})" /></svg>${nodes}</div>`;
}

function editorMarkup(flow, selected) {
  const draftTitle = flow.nodes.find(node => node.id === selected)?.title;
  flow = normalizeInterviewFlow(flow);
  const node = flow.nodes.find(item => item.id === selected);
  if (!node) return '<div class="interview-flow-editor-empty"><h4>节点详情</h4><p>点击面试节点，记录名称、状态、时间和复盘。</p></div>';
  const outgoing = flow.edges.filter(edge => edge.from === node.id).map(edge => {
    const target = flow.nodes.find(item => item.id === edge.to);
    return `<li><span>${escape(target?.title)}</span><button type="button" data-flow-unlink="${escape(edge.to)}" aria-label="移除到${escape(target?.title)}的连线">×</button></li>`;
  }).join("");
  return `<div class="interview-flow-editor-head"><h4>面试安排</h4><button type="button" class="detail-text-button flow-delete" data-flow-action="delete">删除节点</button></div>
    <label><span>面试名称 <span class="required-mark">必填</span></span><input type="text" aria-required="true" data-flow-field="title" value="${escape(draftTitle ?? node.title)}" maxlength="80" placeholder="如：一面 / 技术面 / HR 面" /></label>
    <label><span>面试状态</span><select data-flow-field="status">${statuses.map(option => `<option value="${option.value}"${option.value === node.status ? " selected" : ""}>${option.label}</option>`).join("")}</select></label>
    <div class="interview-flow-date-field"><span>面试日期</span><button class="date-single-trigger${node.scheduledAt ? " has-value" : ""}" type="button" data-flow-date-trigger aria-label="面试日期" aria-expanded="false">${escape(node.scheduledAt.slice(0, 10) || "选择日期")}</button><div class="date-range-picker resume-day-picker interview-flow-date-picker" data-flow-date-picker hidden></div></div>
    <label><span>面试时间</span><input type="time" data-flow-time value="${escape(node.scheduledAt.slice(11) || "09:00")}"${node.scheduledAt ? "" : " disabled"} /></label>
    <label><span>备注 / 面试复盘</span><textarea data-flow-field="note" rows="6" maxlength="10000" placeholder="面试官、形式、准备问题、反馈…">${escape(node.note)}</textarea></label>
    <section class="interview-flow-connections"><h4>后续节点</h4>${outgoing ? `<ul>${outgoing}</ul>` : '<p>暂未连接后续节点</p>'}<button class="ghost-button" type="button" data-flow-action="connect">连接后续面试 →</button></section>`;
}

function mount(root, initialFlow, options = {}) {
  if (mounted.has(root)) return;
  const state = { flow: normalizeInterviewFlow(initialFlow), selected: "", editorOpen: false, connecting: false, from: "", fromPort: "", preview: null, pointer: null, drag: null, suppressClick: false, marker: `interview-arrow-${++nextInstance}` };
  mounted.set(root, state);
  root.innerHTML = `
    <div class="interview-flow-toolbar">
      <div class="interview-flow-heading">
        <h3>面试流程图</h3><span data-flow-count></span>
        <p>点击节点编辑面试安排和复盘，拖动节点调整位置。</p>
      </div>
      <div class="interview-flow-tools">
        <button class="save-button" type="button" data-flow-action="add">＋ 添加节点</button>
        <button class="ghost-button" type="button" data-flow-action="connect" data-flow-connect-toggle aria-pressed="false">连接节点</button>
        <button class="ghost-button" type="button" data-flow-action="layout">自动排版</button>
      </div>
    </div>
    <p class="interview-flow-message" data-flow-message role="status" aria-live="polite"></p>
    <div class="interview-flow-viewport" data-flow-graph role="region" tabindex="0" aria-label="面试流程画布"></div>
    <div class="interview-flow-editor-layer" data-flow-editor-layer hidden>
      <button class="interview-flow-editor-mask" type="button" data-flow-editor-close tabindex="-1" aria-label="关闭面试节点编辑"></button>
      <section class="interview-flow-editor-panel" data-flow-editor-panel role="dialog" aria-modal="true" aria-label="编辑面试节点" tabindex="-1">
        <header class="interview-flow-drawer-head">
          <h3>编辑面试节点</h3>
          <button class="tracker-drawer-close" type="button" data-flow-editor-close aria-label="关闭面试节点编辑">×</button>
        </header>
        <div class="interview-flow-editor" data-flow-editor aria-label="面试节点详情"></div>
        <footer class="interview-flow-drawer-footer">
          <span class="bookmarks-message" data-flow-save-message role="status" aria-live="polite">修改后自动保存在本机</span>
          <button class="save-button" type="button" data-flow-editor-close>完成</button>
        </footer>
      </section>
    </div>
    <ul class="interview-flow-hint">
      <li>点击节点边缘的圆点，再点另一个节点即可连线。点击空白处或按 Esc 取消。</li>
      <li>点击连线即可删除。也可聚焦连线后按 Enter、空格或 Delete 删除。</li>
      <li>聚焦节点后用方向键移动，按住 Shift 可以移动更远。</li>
    </ul>`;
  const graph = root.querySelector("[data-flow-graph]");
  const editor = root.querySelector("[data-flow-editor]");
  const editorLayer = root.querySelector("[data-flow-editor-layer]");
  const editorPanel = root.querySelector("[data-flow-editor-panel]");
  const message = root.querySelector("[data-flow-message]");
  const notice = (text, tone = "success") => {
    message.dataset.tone = tone;
    message.textContent = text;
  };
  const changed = () => options.onChange?.();
  let datePanel = null;
  const closeDate = () => {
    const picker = editor.querySelector?.("[data-flow-date-picker]");
    if (picker) picker.hidden = true;
    editor.querySelector?.("[data-flow-date-trigger]")?.setAttribute("aria-expanded", "false");
    datePanel = null;
  };
  const renderDate = () => {
    const picker = editor.querySelector("[data-flow-date-picker]");
    const node = state.flow.nodes.find(item => item.id === state.selected);
    if (datePanel && picker && node) options.calendar.render(picker, datePanel, node.scheduledAt.slice(0, 10));
  };
  const updatePreview = () => {
    const line = graph.querySelector("[data-flow-preview]");
    const from = state.flow.nodes.find(node => node.id === state.from);
    if (!line || !state.connecting || !from) return;
    const side = state.fromPort || (state.preview ? sideToward(from, state.preview) : "right");
    const start = anchor(from, side);
    const target = state.flow.nodes.find(node => node.id === state.preview?.target);
    const end = target ? anchor(target, state.preview.toPort || sideToward(target, start)) : state.preview || { x: start.x + start.dx * 70, y: start.y + start.dy * 70 };
    line.setAttribute("d", curve(start, { dx: -start.dx, dy: -start.dy, ...end }));
    line.setAttribute("visibility", "visible");
  };
  const focusEditor = () => (editor.querySelector('[data-flow-field="title"]') || editorPanel)?.focus({ preventScroll: true });
  const closeEditor = () => {
    closeDate(); state.editorOpen = false; editorLayer.hidden = true;
    const selected = [...graph.querySelectorAll("[data-flow-select]")].find(element => element.dataset.flowSelect === state.selected);
    (selected || graph).focus?.({ preventScroll: true });
  };
  const draw = (properties = true) => {
    state.drag = null;
    const active = root.ownerDocument?.activeElement;
    const focus = graph.contains?.(active) && (active.dataset.flowSelect || active.dataset.flowPort) ? active.dataset : null;
    graph.innerHTML = graphMarkup(state.flow, state.selected, state.marker, state.connecting ? state.from : "");
    const wasOpen = !editorLayer.hidden;
    if (properties) { datePanel = null; editor.innerHTML = editorMarkup(state.flow, state.selected); }
    state.editorOpen = state.editorOpen && state.flow.nodes.some(node => node.id === state.selected);
    editorLayer.hidden = !state.editorOpen;
    root.querySelector("[data-flow-count]").textContent = `${state.flow.nodes.length} 个节点 · ${state.flow.edges.length} 条连线`;
    const toggle = root.querySelector("[data-flow-connect-toggle]");
    toggle.setAttribute("aria-pressed", String(state.connecting));
    toggle.textContent = state.connecting ? "取消连线" : "连接节点";
    updatePreview();
    if (!state.editorOpen && focus) [...graph.querySelectorAll("[data-flow-select], [data-flow-port]")].find(element => focus.flowSelect ? element.dataset.flowSelect === focus.flowSelect : element.dataset.flowSource === focus.flowSource && element.dataset.flowPort === focus.flowPort)?.focus({ preventScroll: true });
    if (state.editorOpen && !wasOpen) { editor.scrollTop = 0; focusEditor(); }
  };
  const resetConnection = () => { state.connecting = false; state.from = ""; state.fromPort = ""; state.preview = null; state.pointer = null; };
  const cancelConnection = () => { resetConnection(); draw(false); notice("已取消连线。", "cancelled"); };
  const beginConnect = () => {
    if (state.connecting) { cancelConnection(); return; }
    if (state.flow.nodes.length < 2) throw new Error("请先添加至少两个面试节点。");
    if (state.editorOpen) closeEditor();
    state.connecting = true; state.from = state.selected;
    notice(state.from ? "请点击后续面试节点完成连线，点击画布空白取消。" : "先点击起点，再点击后续节点。点击画布空白取消。", "ready");
    draw(false);
  };
  const deleteEdge = target => {
    const { flowFrom: from, flowTo: to } = target.dataset;
    if (!state.flow.edges.some(edge => edge.from === from && edge.to === to)) return;
    state.flow.edges = state.flow.edges.filter(edge => !(edge.from === from && edge.to === to));
    resetConnection(); draw(); changed();
    notice("已删除连线，将自动保存。");
    graph.focus?.({ preventScroll: true });
  };
  root.addEventListener("click", event => {
    if (state.suppressClick && event.detail !== 0) { state.suppressClick = false; return; }
    if (event.target.closest("[data-flow-editor-close]")) { closeEditor(); return; }
    if (event.target.closest("[data-flow-date-trigger]")) {
      if (datePanel) { closeDate(); return; }
      if (!options.calendar) return;
      const node = state.flow.nodes.find(item => item.id === state.selected);
      const picker = editor.querySelector("[data-flow-date-picker]");
      picker.innerHTML = options.calendar.markup();
      datePanel = options.calendar.make(node.scheduledAt.slice(0, 10));
      renderDate(); picker.hidden = false;
      event.target.closest("[data-flow-date-trigger]").setAttribute("aria-expanded", "true");
      options.calendar.align?.(picker, picker.parentElement);
      return;
    }
    if (datePanel && event.target.closest("[data-flow-date-picker]")) {
      if (options.calendar.handle(event, datePanel)) { renderDate(); return; }
      const date = event.target.closest("[data-calendar-date]");
      const clear = event.target.closest("[data-resume-picker-clear]");
      if ((date && !date.disabled) || clear) {
        const node = state.flow.nodes.find(item => item.id === state.selected);
        node.scheduledAt = clear ? "" : `${date.dataset.calendarDate}T${node.scheduledAt.slice(11) || "09:00"}`;
        closeDate(); draw(); changed();
        editor.querySelector("[data-flow-date-trigger]")?.focus({ preventScroll: true });
      } else if (event.target.closest("[data-resume-picker-close], [data-resume-picker-done]")) closeDate();
      return;
    }
    closeDate();
    const target = event.target.closest("[data-flow-action], [data-flow-port], [data-flow-select], [data-flow-node], [data-flow-template], [data-flow-unlink], [data-flow-edge-delete]");
    if (!target) { if (state.connecting && graph.contains(event.target)) cancelConnection(); return; }
    try {
      let modified = false;
      if (Object.hasOwn(target.dataset, "flowEdgeDelete")) { deleteEdge(target); return; }
      if (target.dataset.flowSelect || target.dataset.flowNode || target.dataset.flowPort) {
        const selected = target.dataset.flowSelect || target.dataset.flowNode || target.dataset.flowSource;
        const port = target.dataset.flowPort || "";
        if (state.connecting && state.from) {
          const from = state.flow.nodes.find(node => node.id === state.from);
          const to = state.flow.nodes.find(node => node.id === selected);
          const toPort = port || (state.fromPort && to ? sideToward(to, anchor(from, state.fromPort)) : "");
          state.flow = connect(state.flow, state.from, selected, state.fromPort, toPort);
          modified = true;
          resetConnection(); notice("已添加连线，将自动保存。");
        } else if (state.connecting || port) {
          state.connecting = true; state.from = selected; state.fromPort = port; state.preview = null; state.pointer = null;
          notice("请点击另一个面试节点完成连线，点击画布空白或按 Esc 取消。", "ready");
        } else { state.editorOpen = true; }
        state.selected = selected;
      } else if (target.dataset.flowTemplate) {
        if (state.flow.nodes.length) throw new Error("已有流程，可通过添加节点继续编辑。");
        state.flow = template(target.dataset.flowTemplate); state.selected = state.flow.nodes[0].id; state.editorOpen = true; notice("已创建常见流程，可修改节点名称和状态。");
        modified = true;
      } else if (target.dataset.flowUnlink) {
        state.flow.edges = state.flow.edges.filter(edge => !(edge.from === state.selected && edge.to === target.dataset.flowUnlink)); notice("已移除连线，将自动保存。");
        modified = true;
      } else if (target.dataset.flowAction === "add") {
        state.flow = addNode(state.flow); state.selected = state.flow.nodes.at(-1).id; state.editorOpen = true; resetConnection(); notice("已添加面试节点，在节点详情中填写名称和安排。");
        modified = true;
      } else if (target.dataset.flowAction === "delete") {
        state.flow = removeNode(state.flow, state.selected); state.selected = ""; closeEditor(); resetConnection(); notice("已删除节点及其连线，将自动保存。");
        modified = true;
      } else if (target.dataset.flowAction === "layout") {
        state.flow = layout(state.flow); notice("已按面试前后关系整理位置。");
        modified = true;
      } else if (target.dataset.flowAction === "connect") { beginConnect(); return; }
    draw();
    if (modified) changed();
    } catch (error) { notice(error.message, "error"); }
  });
  const edit = event => {
    const field = event.target.closest("[data-flow-field], [data-flow-time]");
    const node = state.flow.nodes.find(item => item.id === state.selected);
    if (field && Object.hasOwn(field.dataset, "flowTime") && node?.scheduledAt) {
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(field.value)) {
        if (event.type === "change") { field.value = node.scheduledAt.slice(11); notice("请填写完整时分。取消面试安排可在日历中点击「清除日期」。", "error"); }
        return;
      }
      node.scheduledAt = `${node.scheduledAt.slice(0, 10)}T${field.value}`; draw(false); changed(); return;
    }
    if (!field || !node || !["title", "status", "scheduledAt", "note"].includes(field.dataset.flowField)) return;
    node[field.dataset.flowField] = field.value; draw(false); changed();
  };
  root.addEventListener("input", edit);
  root.addEventListener("change", edit);
  const move = (node, x, y) => {
    node.x = Math.max(24, Math.min(6000, x)); node.y = Math.max(24, Math.min(10000, y));
    const element = [...graph.querySelectorAll("[data-flow-node]")].find(item => item.dataset.flowNode === node.id);
    if (!element) { state.drag = null; return; }
    element.style.left = `${node.x}px`; element.style.top = `${node.y}px`;
    const canvas = graph.querySelector(".interview-flow-canvas");
    const { width, height } = canvasSize(state.flow.nodes);
    canvas.style.width = `${width}px`; canvas.style.height = `${height}px`;
    const svg = graph.querySelector("svg"); svg.setAttribute("width", width); svg.setAttribute("height", height);
    const byId = new Map(state.flow.nodes.map(item => [item.id, item]));
    [...svg.querySelectorAll("[data-flow-edge]")].forEach((line, index) => { const edge = state.flow.edges[index]; const d = path(byId.get(edge.from), byId.get(edge.to), edge.fromPort, edge.toPort); line.setAttribute("d", d); line.nextElementSibling?.setAttribute("d", d); });
    updatePreview();
    changed();
  };
  root.addEventListener("pointerdown", event => {
    state.suppressClick = false;
    if (state.drag || state.connecting || event.target.closest("[data-flow-port]")) return;
    const element = event.target.closest("[data-flow-node]");
    const node = state.flow.nodes.find(item => item.id === element?.dataset.flowNode);
    if (!node || event.button !== 0 || event.isPrimary === false) return;
    event.preventDefault();
    element.querySelector("[data-flow-select]")?.focus({ preventScroll: true });
    state.drag = { node, element, pointerId: event.pointerId, moved: false, x: node.x, y: node.y, clientX: event.clientX, clientY: event.clientY, scrollLeft: graph.scrollLeft, scrollTop: graph.scrollTop };
    element.setPointerCapture?.(event.pointerId);
  });
  const followPointer = (clientX, clientY, target) => {
    const canvas = graph.querySelector(".interview-flow-canvas");
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const nodeId = target?.closest("[data-flow-node]")?.dataset.flowNode;
    state.preview = { x: Math.max(0, Math.min(rect.width, clientX - rect.left)), y: Math.max(0, Math.min(rect.height, clientY - rect.top)), target: nodeId !== state.from ? nodeId : "", toPort: target?.closest("[data-flow-port]")?.dataset.flowPort || "" };
    updatePreview();
  };
  root.addEventListener("pointermove", event => {
    if (state.connecting && state.from && graph.contains(event.target)) {
      state.pointer = { clientX: event.clientX, clientY: event.clientY };
      followPointer(event.clientX, event.clientY, event.target); return;
    }
    const drag = state.drag;
    if (!drag || event.pointerId !== drag.pointerId) return;
    const dx = event.clientX - drag.clientX + graph.scrollLeft - drag.scrollLeft;
    const dy = event.clientY - drag.clientY + graph.scrollTop - drag.scrollTop;
    if (!drag.moved && Math.hypot(dx, dy) < 4) return;
    drag.moved = true; drag.element.classList.add("is-dragging");
    event.preventDefault(); move(drag.node, drag.x + dx, drag.y + dy);
  });
  const endDrag = event => {
    const drag = state.drag;
    if (!drag || drag.pointerId !== event.pointerId) return;
    state.drag = null;
    drag.element.classList.remove("is-dragging");
    if (drag.element.hasPointerCapture?.(event.pointerId) !== false) drag.element.releasePointerCapture?.(event.pointerId);
    if (drag.moved) { state.suppressClick = true; state.selected = drag.node.id; draw(); }
  };
  root.addEventListener("pointerup", endDrag);
  root.addEventListener("pointercancel", endDrag);
  root.addEventListener("lostpointercapture", endDrag);
  graph.addEventListener("scroll", () => {
    if (state.connecting && state.pointer) followPointer(state.pointer.clientX, state.pointer.clientY, null);
  });
  root.addEventListener("keydown", event => {
    if (event.key === "Escape" && datePanel) { event.preventDefault(); event.stopPropagation(); closeDate(); editor.querySelector("[data-flow-date-trigger]")?.focus(); return; }
    if (event.key === "Escape" && state.connecting) { event.preventDefault(); event.stopPropagation(); cancelConnection(); return; }
    if (state.editorOpen && event.key === "Escape") { event.preventDefault(); event.stopPropagation(); closeEditor(); return; }
    if (state.editorOpen && event.key === "Tab") {
      event.stopPropagation();
      const fields = [...editorPanel.querySelectorAll('button, input, select, textarea, [tabindex="0"]')].filter(element => !element.disabled && element.getClientRects().length);
      const first = fields[0], last = fields.at(-1);
      const active = root.ownerDocument?.activeElement || event.target;
      if (!first) { event.preventDefault(); editorPanel.focus(); }
      else if (event.shiftKey && (active === first || active === editorPanel)) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && (active === last || active === editorPanel)) { event.preventDefault(); first.focus(); }
      return;
    }
    const edge = event.target.closest("[data-flow-edge-delete]");
    if (edge && ["Enter", " ", "Delete", "Backspace"].includes(event.key)) {
      event.preventDefault(); event.stopPropagation(); closeDate(); deleteEdge(edge); return;
    }
    const select = event.target.closest("[data-flow-select]");
    const node = state.flow.nodes.find(item => item.id === select?.dataset.flowSelect);
    if (!node || !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
    event.preventDefault();
    const step = event.shiftKey ? 80 : 20;
    move(node, node.x + (event.key === "ArrowRight" ? step : event.key === "ArrowLeft" ? -step : 0), node.y + (event.key === "ArrowDown" ? step : event.key === "ArrowUp" ? -step : 0));
  });
  state.draw = draw;
  state.focusEditor = focusEditor;
  const outsideDateClick = event => {
    if (datePanel && !(event.composedPath?.() || []).some(element => element?.dataset && (Object.hasOwn(element.dataset, "flowDatePicker") || Object.hasOwn(element.dataset, "flowDateTrigger")))) closeDate();
  };
  root.ownerDocument?.addEventListener("click", outsideDateClick);
  state.dispose = () => root.ownerDocument?.removeEventListener("click", outsideDateClick);
  draw();
}

function read(root, { focusErrors = true } = {}) {
  const state = mounted.get(root);
  if (!state) return normalizeInterviewFlow(null);
  const invalid = state.flow.nodes.find(node => !String(node.title).trim());
  if (invalid) { if (focusErrors) { state.selected = invalid.id; state.editorOpen = true; state.draw(); state.focusEditor(); } throw new Error("请填写面试节点名称后再保存。"); }
  return normalizeInterviewFlow(state.flow);
}

function dispose(root) {
  mounted.get(root)?.dispose?.();
  mounted.delete(root);
}

globalThis.OfferInterviewFlow = Object.freeze({ mount, read, dispose, addNode, connect, removeNode, layout, template, graphMarkup, editorMarkup });
})();
