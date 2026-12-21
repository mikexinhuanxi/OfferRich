import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import "../company-bookmarks.js";
import "../interview-flow.js";

const model = globalThis.OfferCompanyBookmarks;
const ui = globalThis.OfferInterviewFlow;
const clone = value => JSON.parse(JSON.stringify(value));

function harness(initial = { nodes: [], edges: [] }, options = {}) {
  const listeners = new Map();
  const graphListeners = new Map();
  const editorLayer = { hidden: true };
  const titleField = { focused: 0, focus() { this.focused++; }, getClientRects() { return [{}]; } };
  const doneButton = { focused: 0, focus() { this.focused++; }, getClientRects() { return [{}]; } };
  const editorPanel = { focused: 0, focus() { this.focused++; }, querySelectorAll() { return [titleField, doneButton]; } };
  const dateTrigger = { attrs: {}, setAttribute(name, value) { this.attrs[name] = value; }, focus() {} };
  const datePicker = { hidden: true, innerHTML: "", parentElement: {} };
  const editor = { innerHTML: "", querySelector(selector) { return selector === "[data-flow-date-picker]" ? datePicker : selector === "[data-flow-date-trigger]" ? dateTrigger : selector === '[data-flow-field="title"]' ? titleField : null; } };
  const message = { textContent: "", dataset: {} };
  const count = { textContent: "" };
  const toggle = { textContent: "", attrs: {}, setAttribute(key, value) { this.attrs[key] = value; } };
  const element = (dataset, parent = null, value = "") => ({
    dataset, parent, value, captures: [], style: {}, attrs: {}, classes: new Set(),
    setAttribute(name, value) { this.attrs[name] = value; },
    classList: { add(value) { this.owner.classes.add(value); }, remove(value) { this.owner.classes.delete(value); } },
    closest(selector) {
      for (let current = this; current; current = current.parent) {
        if (selector.split(",").some(part => {
          const attribute = part.trim().match(/^\[data-([a-z-]+)\]$/)?.[1];
          const key = attribute?.replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());
          return key && Object.hasOwn(current.dataset, key);
        })) return current;
      }
      return null;
    },
    focus() {},
    querySelector() { return this.select; },
    setPointerCapture(id) { this.captures.push(id); }, releasePointerCapture(id) { this.captures.push(-id); }
  });
  const line = attrs => ({ attrs, setAttribute(key, value) { this.attrs[key] = value; } });
  const graph = {
    dataset: { flowGraph: "" }, html: "", elements: [], scrollLeft: 0, scrollTop: 0,
    canvas: { style: {}, getBoundingClientRect() { return { left: 20 - graph.scrollLeft, top: 30 - graph.scrollTop, width: parseFloat(this.style.width), height: parseFloat(this.style.height) }; } },
    svg: { attrs: {}, lines: [], setAttribute(key, value) { this.attrs[key] = value; }, querySelectorAll() { return this.lines; } },
    set innerHTML(value) {
      this.html = value;
      this.elements = [...value.matchAll(/data-flow-node="([^"]+)" style="left:([\d.]+)px;top:([\d.]+)px"/g)].map(match => {
        const node = element({ flowNode: match[1] }, this);
        node.classList.owner = node;
        node.style = { left: `${match[2]}px`, top: `${match[3]}px` };
        node.select = element({ flowSelect: match[1] }, node);
        node.ports = ["top", "right", "bottom", "left"].map(side => element({ flowPort: side, flowSource: match[1] }, node));
        return node;
      });
      const size = value.match(/style="width:([\d.]+)px;height:([\d.]+)px"/);
      if (size) this.canvas.style = { width: `${size[1]}px`, height: `${size[2]}px` };
      const paths = value.split("</defs>")[1]?.split("</svg>")[0] || "";
      this.svg.lines = [...paths.matchAll(/<path data-flow-edge d="([^"]+)"/g)].map(match => ({ ...line({ d: match[1] }), nextElementSibling: line({ d: match[1] }) }));
      this.preview = paths.includes("data-flow-preview") ? line({ visibility: "hidden" }) : null;
    },
    get innerHTML() { return this.html; },
    contains(target) { for (let current = target; current; current = current.parent) if (current === this) return true; return false; },
    addEventListener(type, listener) { graphListeners.set(type, listener); },
    querySelectorAll(selector) { return selector === "[data-flow-node]" ? this.elements : this.elements.flatMap(node => [node.select, ...node.ports]); },
    querySelector(selector) { return selector === "svg" ? this.svg : selector === "[data-flow-preview]" ? this.preview : this.elements.length ? this.canvas : null; }
  };
  const root = {
    innerHTML: "",
    addEventListener(type, handler) { listeners.set(type, handler); },
    querySelector(selector) { return { "[data-flow-graph]": graph, "[data-flow-editor]": editor, "[data-flow-editor-layer]": editorLayer, "[data-flow-editor-panel]": editorPanel, "[data-flow-message]": message, "[data-flow-count]": count, "[data-flow-connect-toggle]": toggle }[selector]; }
  };
  ui.mount(root, initial, options);
  const target = (dataset, value = "", parent = null) => {
    if (Object.hasOwn(dataset, "flowGraph")) return element(dataset, graph);
    const node = graph.elements.find(node => node.dataset.flowNode === (dataset.flowNode || dataset.flowSelect || dataset.flowSource));
    return dataset.flowNode ? node : dataset.flowSelect ? node.select : dataset.flowPort ? node.ports.find(port => port.dataset.flowPort === dataset.flowPort) : element(dataset, parent, value);
  };
  const click = (dataset, detail = 1) => listeners.get("click")({ target: target(dataset), detail });
  const edit = (field, value) => listeners.get("input")({ target: target({ flowField: field }, value) });
  return { root, graph, editor, editorLayer, editorPanel, titleField, doneButton, message, count, toggle, listeners, graphListeners, target, click, edit, datePicker, dateTrigger };
}

test("旧记录补空面试流程，节点/连线归一化去重并过滤无效输入，保留多行笔记", () => {
  assert.deepEqual(model.normalizeBookmark({ company: "旧公司" }).interviewFlow, { nodes: [], edges: [] });
  const raw = { nodes: [
    { id: "a", title: " 一面 ", status: "scheduled", scheduledAt: "2028-02-29T14:30", note: "  问题\n\n反馈  ", x: -9, y: Infinity, secret: "ignored" },
    { id: "a", title: "重复" }, { id: '<img>', title: "无效" },
    { id: "b", title: "HR 面", status: '<script>', scheduledAt: "2027-02-29T25:99", x: 99999, y: 99999 }
  ], edges: [{ from: "a", to: "b" }, { from: "a", to: "b" }, { from: "a", to: "missing" }, { from: "a", to: "a" }, null] };
  const flow = model.normalizeInterviewFlow(raw);
  assert.equal(flow.nodes.length, 2); assert.deepEqual(flow.edges, [{ from: "a", to: "b" }]);
  assert.equal(flow.nodes[0].scheduledAt, "2028-02-29T14:30");
  assert.equal(flow.nodes[0].note, "  问题\n\n反馈  ");
  assert.equal(flow.nodes[0].x, 24); assert.equal(flow.nodes[1].x, 6000); assert.equal(flow.nodes[1].y, 10000);
  assert.equal(flow.nodes[1].status, "pending"); assert.equal(flow.nodes[1].scheduledAt, "");
  assert.equal(Object.hasOwn(flow.nodes[0], "secret"), false); assert.equal(raw.nodes[0].x, -9);
});

test("自定义节点可连分支和回路，拒绝自连接/重复/悬空连线，删除时移除相关连线", () => {
  let flow = ui.template("rounds");
  const [a, b, c] = flow.nodes.map(node => node.id);
  flow = ui.addNode(flow, "交叉面"); const d = flow.nodes.at(-1).id;
  flow = ui.connect(flow, a, d); flow = ui.connect(flow, d, c); flow = ui.connect(flow, c, a);
  assert.equal(flow.nodes.at(-1).title, "交叉面"); assert.equal(flow.edges.length, 5);
  assert.throws(() => ui.connect(flow, a, a), /另一个/);
  assert.throws(() => ui.connect(flow, a, b), /已经/);
  assert.throws(() => ui.connect(flow, a, "missing"), /不存在/);
  const next = ui.removeNode(flow, a);
  assert.equal(next.nodes.length, 3); assert.ok(next.edges.every(edge => edge.from !== a && edge.to !== a));
  assert.equal(flow.nodes.length, 4); assert.equal(flow.edges.length, 5);
});

test("常见模板与自动排版保留节点资料和连线，分支与回路均不重叠", () => {
  let flow = ui.template("technical");
  assert.deepEqual(flow.nodes.map(node => node.title), ["技术一面", "技术二面", "HR 面"]);
  const [a, , c] = flow.nodes.map(node => node.id);
  flow = ui.connect(flow, c, a);
  flow.nodes[0].note = "准备问题"; flow.nodes[0].scheduledAt = "2026-10-30T09:15";
  const before = clone(flow);
  const arranged = ui.layout(flow);
  assert.deepEqual(flow, before); assert.deepEqual(arranged.edges, flow.edges);
  assert.equal(arranged.nodes[0].note, "准备问题");
  assert.equal(new Set(arranged.nodes.map(node => `${node.x}:${node.y}`)).size, 3);
  let many = { nodes: [], edges: [] };
  for (let i = 0; i < 50; i++) many = ui.addNode(many, `第${i + 1}轮`);
  const grid = ui.layout(many);
  assert.equal(new Set(grid.nodes.map(node => `${node.x}:${node.y}`)).size, 50);
  assert.deepEqual(model.normalizeInterviewFlow(grid), grid);
  assert.throws(() => ui.addNode(many), /50/);
});

test("流程画布与节点编辑文本安全转义，SVG箭头使用实际节点位置", () => {
  const flow = model.normalizeInterviewFlow({ nodes: [
    { id: "a", title: '<img src=x onerror="x">', note: "</textarea><script>x</script>", status: 'passed" onclick="x', x: 60, y: 60 },
    { id: "b", title: "HR 面", x: 340, y: 60 }
  ], edges: [{ from: "a", to: "b" }] });
  const graph = ui.graphMarkup(flow, "a"); const properties = ui.editorMarkup(flow, "a");
  assert.match(graph, /&lt;img/); assert.doesNotMatch(graph, /<img|onclick=|onerror="/);
  assert.match(properties, /&lt;\/textarea&gt;/); assert.doesNotMatch(properties, /<script>/);
  assert.match(graph, /marker-end="url\(#interview-arrow\)"/);
  assert.match(graph, /M 296 120 C/); assert.match(graph, /340 120/);
  assert.match(graph, /status-pending/);
  assert.match(graph, /data-flow-edge-delete data-flow-from="a" data-flow-to="b" role="button" tabindex="0"/);
  assert.match(graph, /class="interview-flow-edge-hit"/);
  assert.doesNotMatch(graph, /<svg[^>]*aria-hidden="true"/);
});

test("流程在岗位间独立，普通编辑/浮窗投递更新保留流程且不制造阶段历史", () => {
  const flow = ui.template("rounds");
  let list = model.upsertBookmark([], { company: "公司A", stage: "interview", interviewFlow: flow }, 1000);
  const id = list[0].id;
  list = model.upsertBookmark(list, { id, company: "公司A", stage: "interview", note: "新备注" }, 2000);
  assert.deepEqual(list[0].interviewFlow, flow); assert.equal(list[0].history.length, 0);
  list = model.upsertBookmark(list, { company: "公司B" }, 3000);
  assert.equal(list[1].interviewFlow.nodes.length, 0);
  list = model.upsertBookmark(list, { ...list[0], interviewFlow: { nodes: [], edges: [] } }, 4000);
  assert.equal(list[0].interviewFlow.nodes.length, 0); assert.equal(list[0].stage, "interview");
  assert.equal(flow.nodes.length, 3);
});

test("节点资料、位置和连线随本地记录存取，CSV不包含面试笔记", async () => {
  const previous = globalThis.chrome;
  const store = {};
  globalThis.chrome = { runtime: {}, storage: { local: {
    get(keys, callback) { callback(clone(store)); }, set(values, callback) { Object.assign(store, clone(values)); callback(); }
  } } };
  try {
    const flow = ui.template("technical"); flow.nodes[0].note = "面试私有笔记"; flow.nodes[0].status = "passed";
    const list = model.upsertBookmark([], { company: "公司", interviewFlow: flow }, 1000);
    await model.saveBookmarks(list);
    const loaded = await model.loadBookmarks();
    assert.deepEqual(loaded[0].interviewFlow, flow);
    assert.doesNotMatch(model.exportBookmarksCsv(loaded), /面试私有笔记|interviewFlow/);
  } finally { if (previous === undefined) delete globalThis.chrome; else globalThis.chrome = previous; }
});

test("真实流程编辑事件创建模板、修改资料、添加分支、连线与删除均保留草稿", () => {
  const h = harness();
  assert.match(h.graph.html, /创建|画出/);
  h.click({ flowTemplate: "technical" });
  let flow = ui.read(h.root); assert.equal(flow.nodes.length, 3);
  const first = flow.nodes[0].id;
  h.click({ flowSelect: first }); h.edit("title", "技术一面 / 业务面"); h.edit("status", "passed"); h.edit("scheduledAt", "2026-10-30T13:30"); h.edit("note", "  复盘\n\n下一步  ");
  flow = ui.read(h.root);
  assert.equal(flow.nodes[0].title, "技术一面 / 业务面"); assert.equal(flow.nodes[0].status, "passed");
  assert.equal(flow.nodes[0].note, "  复盘\n\n下一步  ");
  h.click({ flowAction: "add" }); flow = ui.read(h.root); const added = flow.nodes.at(-1).id;
  h.edit("title", "业务加面");
  h.click({ flowSelect: first }); h.click({ flowAction: "connect" }); h.click({ flowSelect: added });
  assert.equal(ui.read(h.root).edges.length, 3);
  h.click({ flowSelect: first }); h.click({ flowUnlink: added });
  assert.equal(ui.read(h.root).edges.length, 2);
  h.click({ flowSelect: added }); h.click({ flowAction: "delete" });
  assert.equal(ui.read(h.root).nodes.length, 3); assert.equal(ui.read(h.root).nodes[0].status, "passed");
  assert.match(h.count.textContent, /3 个节点/);
});

test("点击已有连线只删除对应方向，保留节点资料和其他分支并触发自动保存", () => {
  let flow = ui.template("rounds");
  const [a, b, c] = flow.nodes.map(node => node.id);
  flow = ui.connect(flow, b, a); flow = ui.connect(flow, a, c);
  flow.nodes[0].note = "保留复盘";
  let saves = 0;
  const h = harness(flow, { onChange() { saves++; } });
  h.click({ flowSelect: c }); // 删除不依赖当前选中的节点。
  h.click({ flowEdgeDelete: "", flowFrom: a, flowTo: b });
  const next = ui.read(h.root);
  assert.deepEqual(next.nodes, flow.nodes);
  assert.deepEqual(next.edges, flow.edges.filter(edge => !(edge.from === a && edge.to === b)));
  assert.equal(saves, 1); assert.match(h.count.textContent, /3 条连线/);
  assert.match(h.message.textContent, /已删除连线.*自动保存/);
  h.click({ flowEdgeDelete: "", flowFrom: a, flowTo: b });
  assert.equal(saves, 1); // 过期目标不触发第二次保存。
});

test("点击连线的子路径也能删除，连线预览清理后仍可继续连接", () => {
  const flow = ui.template("rounds"); const [a, b] = flow.nodes.map(node => node.id);
  const h = harness(flow);
  h.click({ flowPort: "right", flowSource: a });
  const edge = h.target({ flowEdgeDelete: "", flowFrom: a, flowTo: b });
  h.listeners.get("click")({ target: h.target({}, "", edge), detail: 1 });
  assert.equal(ui.read(h.root).edges.length, 1);
  assert.equal(h.toggle.attrs["aria-pressed"], "false");
  h.click({ flowPort: "right", flowSource: a }); h.click({ flowSelect: b });
  assert.equal(ui.read(h.root).edges.length, 2);
});

test("已有连线支持键盘删除，每次删除均触发保存且不删除节点", () => {
  for (const key of ["Enter", " ", "Delete", "Backspace"]) {
    const flow = ui.template("rounds"); const edge = flow.edges[0]; let saves = 0;
    const h = harness(flow, { onChange() { saves++; } }); let prevented = false, stopped = false;
    h.listeners.get("keydown")({ target: h.target({ flowEdgeDelete: "", flowFrom: edge.from, flowTo: edge.to }), key,
      preventDefault() { prevented = true; }, stopPropagation() { stopped = true; } });
    assert.equal(ui.read(h.root).nodes.length, 3); assert.equal(ui.read(h.root).edges.length, 1);
    assert.equal(saves, 1); assert.ok(prevented && stopped);
  }
});

test("删除最后一条连线可保存并重新载入，节点资料保留", () => {
  const flow = ui.template("rounds"); flow.edges = [{ ...flow.edges[0], fromPort: "bottom", toPort: "top" }];
  const h = harness(flow); const edge = flow.edges[0];
  h.click({ flowEdgeDelete: "", flowFrom: edge.from, flowTo: edge.to });
  const list = model.upsertBookmark([], { company: "公司", interviewFlow: ui.read(h.root) }, 1000);
  const reopened = harness(list[0].interviewFlow);
  assert.equal(ui.read(reopened.root).edges.length, 0);
  assert.deepEqual(ui.read(reopened.root).nodes, flow.nodes);
});

test("点击节点从右侧编辑，关闭按钮和遮罩收起面板且草稿/自动保存不受影响", () => {
  const flow = ui.template("rounds"); const first = flow.nodes[0].id; let saves = 0;
  const h = harness(flow, { onChange() { saves++; } });
  assert.equal(h.editorLayer.hidden, true);
  assert.match(h.root.innerHTML, /data-flow-editor-panel role="dialog" aria-modal="true"/);
  h.click({ flowSelect: first });
  assert.equal(h.editorLayer.hidden, false); assert.equal(h.titleField.focused, 1);
  h.edit("note", "编辑中的复盘");
  h.click({ flowEditorClose: "" });
  assert.equal(h.editorLayer.hidden, true); assert.equal(saves, 1);
  h.click({ flowSelect: first }); assert.match(h.editor.innerHTML, /编辑中的复盘/);
  assert.equal(h.titleField.focused, 2);
  h.click({ flowEditorClose: "" }); assert.equal(h.editorLayer.hidden, true);
  assert.equal(saves, 1);
});

test("Esc只关闭节点编辑，Tab焦点限制在右侧编辑面板", () => {
  const h = harness(ui.template("rounds")); h.click({ flowSelect: ui.read(h.root).nodes[0].id });
  let stopped = 0, prevented = 0;
  const key = (value, target, shiftKey = false) => h.listeners.get("keydown")({ key: value, target, shiftKey,
    stopPropagation() { stopped++; }, preventDefault() { prevented++; } });
  key("Tab", h.doneButton); assert.equal(h.titleField.focused, 2);
  key("Tab", h.titleField, true); assert.equal(h.doneButton.focused, 1);
  key("Escape", h.target({})); assert.equal(h.editorLayer.hidden, true);
  assert.equal(stopped, 3); assert.equal(prevented, 3);
});

test("连接操作和拖动不弹出编辑，编辑中的连接入口收起面板后可选目标", () => {
  const flow = ui.template("rounds"); const [a, , c] = flow.nodes.map(node => node.id);
  const h = harness(flow);
  h.click({ flowPort: "bottom", flowSource: a }); assert.equal(h.editorLayer.hidden, true);
  h.click({ flowSelect: c }); assert.equal(h.editorLayer.hidden, true);
  h.click({ flowSelect: a }); assert.equal(h.editorLayer.hidden, false);
  h.click({ flowAction: "connect" }); assert.equal(h.editorLayer.hidden, true);
  h.click({ flowAction: "connect" });
  const event = { target: h.target({ flowNode: a }), pointerId: 1, button: 0, clientX: 100, clientY: 100, preventDefault() {} };
  h.listeners.get("pointerdown")(event);
  h.listeners.get("pointermove")({ ...event, clientX: 200 }); h.listeners.get("pointerup")(event);
  assert.equal(h.editorLayer.hidden, true);
});

test("新增自动打开编辑，删除收起，空标题显式校验重开编辑但自动保存不抢焦点", () => {
  const h = harness(); h.click({ flowAction: "add" }); assert.equal(h.editorLayer.hidden, false);
  h.edit("title", ""); h.click({ flowEditorClose: "" });
  assert.throws(() => ui.read(h.root, { focusErrors: false }), /名称/); assert.equal(h.editorLayer.hidden, true);
  assert.throws(() => ui.read(h.root), /名称/); assert.equal(h.editorLayer.hidden, false);
  h.edit("title", "技术面"); h.click({ flowAction: "delete" });
  assert.equal(h.editorLayer.hidden, true); assert.equal(ui.read(h.root).nodes.length, 0);
});

test("面试画布只为实际节点留出边距，移动和重绘后连线层大小一致", async () => {
  const h = harness();
  assert.match(h.graph.html, /data-flow-template="rounds"/);
  assert.match(h.graph.html, /data-flow-template="technical"/);
  h.click({ flowAction: "add" });
  const first = ui.read(h.root).nodes[0];
  assert.deepEqual(h.graph.canvas.style, { width: "356px", height: "240px" });
  h.click({ flowEditorClose: "" });
  const event = { target: h.target({ flowSelect: first.id }), pointerId: 3, button: 0, clientX: 100, clientY: 100, preventDefault() {} };
  h.listeners.get("pointerdown")(event);
  h.listeners.get("pointermove")({ ...event, clientX: 1100, clientY: 700 });
  assert.deepEqual(h.graph.canvas.style, { width: "1356px", height: "840px" });
  assert.deepEqual(h.graph.svg.attrs, { width: 1356, height: 840 });
  h.listeners.get("pointerup")(event);
  assert.match(h.graph.html, /width="1356" height="840"/);
  assert.deepEqual(h.graph.canvas.style, { width: "1356px", height: "840px" });
  const css = await readFile(new URL("../styles.css", import.meta.url), "utf8");
  assert.match(css, /\.interview-flow-canvas \{[^}]*min-width: 100%;[^}]*min-height: 100%/);
});

test("面试流程按操作结果区分引导、失败、取消和成功", () => {
  const h = harness(ui.template("rounds"));
  const [first, , third] = ui.read(h.root).nodes;
  h.click({ flowPort: "bottom", flowSource: first.id });
  assert.equal(h.message.dataset.tone, "ready");
  h.click({ flowSelect: first.id });
  assert.equal(h.message.dataset.tone, "error");
  h.click({ flowGraph: "" });
  assert.equal(h.message.dataset.tone, "cancelled");
  h.click({ flowPort: "bottom", flowSource: first.id });
  h.click({ flowSelect: third.id });
  assert.equal(h.message.dataset.tone, "success");
  assert.match(h.message.textContent, /已添加连线/);
});

test("流程图拖动与键盘移动更新节点和箭头，位置不会越出画布边界", () => {
  const h = harness(ui.template("rounds"));
  const before = ui.read(h.root); const first = before.nodes[0];
  const handle = h.target({ flowSelect: first.id });
  const node = h.target({ flowNode: first.id });
  const event = { target: handle, pointerId: 7, button: 0, clientX: 100, clientY: 100, preventDefault() {} };
  const originalPath = h.graph.svg.lines[0].attrs.d;
  h.listeners.get("pointerdown")(event);
  h.listeners.get("pointermove")({ ...event, clientX: 200, clientY: 180 });
  assert.equal(ui.read(h.root).nodes[0].x, first.x + 100);
  assert.equal(ui.read(h.root).nodes[0].y, first.y + 80);
  assert.notEqual(h.graph.svg.lines[0].attrs.d, originalPath);
  assert.equal(h.graph.svg.lines[0].nextElementSibling.attrs.d, h.graph.svg.lines[0].attrs.d);
  h.listeners.get("pointerup")(event); assert.deepEqual(node.captures, [7, -7]);
  h.listeners.get("keydown")({ target: handle, key: "ArrowDown", shiftKey: true, preventDefault() {} });
  assert.equal(ui.read(h.root).nodes[0].y, first.y + 160);
  const nextEvent = { ...event, target: h.target({ flowSelect: first.id }) };
  h.listeners.get("pointerdown")(nextEvent);
  h.listeners.get("pointermove")({ ...nextEvent, clientX: -9999, clientY: -9999 });
  assert.equal(ui.read(h.root).nodes[0].x, 24); assert.equal(ui.read(h.root).nodes[0].y, 24);
  h.listeners.get("pointercancel")(event);
});

test("新增节点的文字和边框均可拖动，轻点仍编辑，拖动后不误触点击", () => {
  const h = harness(); h.click({ flowAction: "add" }); h.edit("title", "自定义加面");
  const first = ui.read(h.root).nodes[0];
  const node = h.target({ flowNode: first.id });
  const text = h.target({}, "", node.select);
  const down = { target: text, pointerId: 4, button: 0, clientX: 110, clientY: 120, preventDefault() {} };
  h.listeners.get("pointerdown")(down);
  h.listeners.get("pointermove")({ ...down, clientX: 112, clientY: 121 });
  assert.deepEqual(ui.read(h.root).nodes[0], first);
  h.listeners.get("pointerup")(down); h.click({ flowSelect: first.id });
  assert.match(h.editor.innerHTML, /自定义加面/);
  h.listeners.get("pointerdown")({ ...down, target: h.target({ flowNode: first.id }) });
  h.listeners.get("pointermove")({ ...down, pointerId: 9, clientX: 300 });
  assert.equal(ui.read(h.root).nodes[0].x, first.x);
  h.graph.scrollLeft = 30; h.graph.scrollTop = 20;
  h.listeners.get("pointermove")({ ...down, clientX: 210, clientY: 170 });
  assert.equal(ui.read(h.root).nodes[0].x, first.x + 130);
  assert.equal(ui.read(h.root).nodes[0].y, first.y + 70);
  h.listeners.get("pointerup")(down);
  h.click({ flowAction: "add" }); // 浏览器在释放拖动后生成的点击被吞掉。
  assert.equal(ui.read(h.root).nodes.length, 1);
  h.listeners.get("pointerdown")({ target: h.target({}), button: 0 });
  h.click({ flowAction: "add" });
  assert.equal(ui.read(h.root).nodes.length, 2);
  const before = ui.read(h.root);
  h.listeners.get("pointerdown")({ ...down, button: 2, target: h.target({ flowNode: first.id }) });
  h.listeners.get("pointermove")({ ...down, clientX: 900 });
  assert.deepEqual(ui.read(h.root), before);
});

test("四边中点连接球生成跟随指针的箭头，空白点击和Esc清除预览而不保存悬空边", () => {
  // 远处的第二个节点撑开画布，模拟可横纵滚动的流程。
  const h = harness({ nodes: [{ id: "a", title: "一面", x: 60, y: 60 }, { id: "b", title: "二面", x: 640, y: 320 }], edges: [] });
  const first = ui.read(h.root).nodes[0];
  for (const side of ["top", "right", "bottom", "left"]) {
    assert.match(h.graph.html, new RegExp(`data-flow-port="${side}" data-flow-source="${first.id}"`));
  }
  assert.doesNotMatch(h.graph.html, /data-flow-move|interview-flow-handle/);
  h.click({ flowPort: "top", flowSource: first.id });
  assert.equal(h.graph.preview.attrs.visibility, "visible");
  assert.match(h.graph.preview.attrs.d, /^M 178 60 C/);
  assert.match(h.graph.preview.attrs.d, /178 -10$/);
  h.listeners.get("pointermove")({ target: h.target({ flowGraph: "" }), clientX: 400, clientY: 240 });
  assert.match(h.graph.preview.attrs.d, /380 210$/);
  h.graph.scrollLeft = 80; h.graph.scrollTop = 40; h.graphListeners.get("scroll")();
  assert.match(h.graph.preview.attrs.d, /460 250$/);
  h.click({ flowGraph: "" });
  assert.equal(h.graph.preview.attrs.visibility, "hidden");
  assert.equal(h.toggle.attrs["aria-pressed"], "false"); assert.equal(ui.read(h.root).edges.length, 0);
  h.click({ flowPort: "bottom", flowSource: first.id });
  let stopped = false;
  h.listeners.get("keydown")({ key: "Escape", target: h.target({}), preventDefault() {}, stopPropagation() { stopped = true; } });
  assert.equal(stopped, true); assert.equal(h.graph.preview.attrs.visibility, "hidden");
  assert.equal(ui.read(h.root).edges.length, 0);
  h.click({ flowPort: "left", flowSource: first.id }); h.click({ flowAction: "connect" });
  assert.equal(h.toggle.attrs["aria-pressed"], "false"); assert.equal(h.graph.preview.attrs.visibility, "hidden");
});

test("点击球开始连线时不拖动，点击目标正文或连接球完成并保留指定边缘", () => {
  const initial = ui.template("rounds"); initial.edges = [];
  const h = harness(initial); const [first, second, third] = ui.read(h.root).nodes;
  const event = { target: h.target({ flowPort: "bottom", flowSource: first.id }), pointerId: 2, button: 0, clientX: 190, clientY: 210, preventDefault() {} };
  h.listeners.get("pointerdown")(event);
  h.listeners.get("pointermove")({ ...event, clientX: 220 });
  h.listeners.get("pointerup")(event);
  assert.deepEqual(ui.read(h.root).nodes[0], first);
  h.click({ flowPort: "bottom", flowSource: first.id });
  const target = h.target({ flowSelect: second.id });
  h.listeners.get("pointerdown")({ ...event, target });
  h.listeners.get("pointermove")({ ...event, target, clientX: 400, clientY: 150 });
  assert.match(h.graph.preview.attrs.d, /^M 178 180 C/);
  assert.match(h.graph.preview.attrs.d, /340 120$/);
  h.listeners.get("pointerup")({ ...event, target });
  h.click({ flowSelect: second.id });
  assert.deepEqual(ui.read(h.root).nodes, initial.nodes);
  assert.deepEqual(ui.read(h.root).edges, [{ from: first.id, to: second.id, fromPort: "bottom", toPort: "left" }]);
  assert.equal(h.graph.preview.attrs.visibility, "hidden");
  h.click({ flowPort: "right", flowSource: second.id }); h.click({ flowPort: "top", flowSource: third.id });
  assert.deepEqual(ui.read(h.root).edges[1], { from: second.id, to: third.id, fromPort: "right", toPort: "top" });
  const before = h.graph.svg.lines[1].attrs.d;
  h.listeners.get("keydown")({ target: h.target({ flowSelect: third.id }), key: "ArrowDown", preventDefault() {} });
  assert.notEqual(h.graph.svg.lines[1].attrs.d, before);
  assert.match(h.graph.svg.lines[1].attrs.d, /738 80$/);
});

test("上下左右端点随记录持久保留，旧自动连线兼容，无效端口被过滤", async () => {
  const flow = ui.template("rounds"); const [a, b, c] = flow.nodes.map(node => node.id);
  flow.edges = [{ from: a, to: b, fromPort: "left", toPort: "bottom" }, { from: b, to: c, fromPort: "constructor", toPort: '<img src=x>' }];
  const normalized = model.normalizeInterviewFlow(flow);
  assert.deepEqual(normalized.edges[0], flow.edges[0]); assert.deepEqual(normalized.edges[1], { from: b, to: c });
  const record = model.upsertBookmark([], { company: "公司", interviewFlow: flow }, 1000)[0];
  const updated = model.upsertBookmark([record], { id: record.id, company: "公司", note: "保留端口" }, 2000)[0];
  assert.deepEqual(updated.interviewFlow, normalized);
  const h = harness(JSON.parse(JSON.stringify(updated.interviewFlow)));
  assert.match(h.graph.svg.lines[0].attrs.d, /^M 60 120 C/); assert.match(h.graph.svg.lines[0].attrs.d, /458 180$/);
  h.click({ flowAction: "layout" });
  assert.deepEqual(ui.read(h.root).edges, normalized.edges);
  assert.match(h.graph.svg.lines[0].attrs.d, /^M 60 110 C/); assert.match(h.graph.svg.lines[0].attrs.d, /178 350$/);
  const css = await readFile(new URL("../styles.css", import.meta.url), "utf8");
  assert.match(css, /\.interview-flow-node \{[^}]*touch-action: none/);
  assert.match(css, /\.interview-flow-port\.port-top \{[^}]*left: 50%/);
  assert.match(css, /\.interview-flow-port\.port-bottom \{[^}]*left: 50%/);
  assert.match(css, /\.interview-flow-port\.port-left \{[^}]*top: 50%/);
  assert.match(css, /\.interview-flow-port\.port-right \{[^}]*top: 50%/);
});

test("连线可取消且Escape不关闭详情，重复/自身连线不破坏流程", () => {
  const h = harness(ui.template("rounds")); const first = ui.read(h.root).nodes[0].id;
  h.click({ flowSelect: first }); h.click({ flowAction: "connect" }); h.click({ flowSelect: first });
  assert.match(h.message.textContent, /另一个/); assert.equal(ui.read(h.root).edges.length, 2);
  let stopped = false;
  h.listeners.get("keydown")({ key: "Escape", target: h.target({}), preventDefault() {}, stopPropagation() { stopped = true; } });
  assert.equal(stopped, true); assert.equal(h.toggle.attrs["aria-pressed"], "false");
  h.click({ flowAction: "connect" }); h.click({ flowSelect: ui.read(h.root).nodes[1].id });
  assert.match(h.message.textContent, /已经/); assert.equal(ui.read(h.root).edges.length, 2);
});

test("读取校验空节点标题，重新挂载不重置草稿，读取结果和其他岗位互相隔离", () => {
  const h = harness(); h.click({ flowAction: "add" }); h.edit("title", "");
  assert.throws(() => ui.read(h.root), /节点名称/);
  assert.match(h.editor.innerHTML, /data-flow-field="title" value=""/);
  h.edit("title", "HR 面");
  const listeners = h.listeners.size; ui.mount(h.root, ui.template("technical"));
  assert.equal(h.listeners.size, listeners); assert.equal(ui.read(h.root).nodes.length, 1);
  const copy = ui.read(h.root); copy.nodes[0].title = "外部修改";
  assert.equal(ui.read(h.root).nodes[0].title, "HR 面");
  const other = harness(); assert.equal(ui.read(other.root).nodes.length, 0);
});

test("设置页加载面试模块且检查覆盖语法，表单只保留两个顶层标签与概览入口", async () => {
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  const app = await readFile(new URL("../app.js", import.meta.url), "utf8");
  const packageJson = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));
  assert.ok(html.indexOf('src="./company-bookmarks.js"') < html.indexOf('src="./interview-flow.js"'));
  assert.ok(html.indexOf('src="./interview-flow.js"') < html.indexOf('src="./app.js"'));
  assert.match(packageJson.scripts.check, /node --check interview-flow\.js/);
  assert.match(app, /\["overview", "岗位概览"\], \["interviews", "面试进展"\]/);
  assert.match(app, /data-detail-goto="information"/); assert.match(app, /data-detail-goto="notes"/); assert.match(app, /data-detail-goto="progress"/);
});

test("只有真实流程变更通知自动保存，选择节点和取消预览不触发保存", () => {
  let changes = 0;
  const h = harness(undefined, { onChange() { changes++; } });
  h.click({ flowAction: "add" }); assert.equal(changes, 1);
  const first = ui.read(h.root).nodes[0];
  h.click({ flowSelect: first.id }); h.click({ flowPort: "right", flowSource: first.id }); h.click({ flowGraph: "" });
  assert.equal(changes, 1);
  h.edit("title", "改名"); assert.equal(changes, 2);
  h.listeners.get("keydown")({ target: h.target({ flowSelect: first.id }), key: "ArrowRight", preventDefault() {} });
  assert.equal(changes, 3);
  h.click({ flowAction: "add" }); const second = ui.read(h.root).nodes[1];
  h.click({ flowPort: "right", flowSource: first.id }); h.click({ flowSelect: second.id });
  assert.equal(changes, 5);
  h.click({ flowAction: "delete" }); assert.equal(changes, 6);
});

test("节点日期选择、时分修改、清除和Esc沿用共用日历并通知保存", () => {
  let changes = 0; let renders = 0;
  const calendar = { markup: () => "共用日历", make: value => ({ value }), render() { renders++; }, handle: () => false };
  const h = harness(undefined, { calendar, onChange() { changes++; } });
  h.click({ flowAction: "add" });
  assert.doesNotMatch(h.editor.innerHTML, /datetime-local/);
  assert.match(h.editor.innerHTML, /type="time"[^>]*disabled/);
  h.click({ flowDateTrigger: "" });
  assert.equal(h.datePicker.hidden, false); assert.equal(h.datePicker.innerHTML, "共用日历"); assert.equal(renders, 1);
  const day = h.target({ calendarDate: "2028-02-29" }, "", h.target({ flowDatePicker: "" }));
  h.listeners.get("click")({ target: day });
  assert.equal(ui.read(h.root).nodes[0].scheduledAt, "2028-02-29T09:00"); assert.equal(changes, 2);
  h.listeners.get("input")({ target: h.target({ flowTime: "" }, "14:35") });
  assert.equal(ui.read(h.root).nodes[0].scheduledAt, "2028-02-29T14:35"); assert.equal(changes, 3);
  const partialTime = h.target({ flowTime: "" }, "");
  h.listeners.get("input")({ type: "input", target: partialTime }); assert.equal(partialTime.value, "");
  h.listeners.get("change")({ type: "change", target: partialTime }); assert.equal(partialTime.value, "14:35");
  assert.equal(changes, 3);
  h.click({ flowDateTrigger: "" });
  const another = h.target({ calendarDate: "2028-03-01" }, "", h.target({ flowDatePicker: "" }));
  h.listeners.get("click")({ target: another });
  assert.equal(ui.read(h.root).nodes[0].scheduledAt, "2028-03-01T14:35");
  h.click({ flowDateTrigger: "" });
  h.listeners.get("click")({ target: h.target({ resumePickerClear: "" }, "", h.target({ flowDatePicker: "" })) });
  assert.equal(ui.read(h.root).nodes[0].scheduledAt, ""); assert.equal(changes, 5);
  h.click({ flowDateTrigger: "" });
  let stopped = false;
  h.listeners.get("keydown")({ key: "Escape", preventDefault() {}, stopPropagation() { stopped = true; } });
  assert.equal(stopped, true); assert.equal(h.datePicker.hidden, true); assert.equal(h.editorLayer.hidden, false); assert.equal(changes, 5);
});
