import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';
import '../resume-schema.js';

const app = await readFile(new URL('../app.js', import.meta.url), 'utf8');
const schema = globalThis.OfferResumeSchema;
const positioning = app.slice(app.indexOf('function revealResumeItem('),
  app.indexOf('form.addEventListener("click", (event) => {\n  const dateTrigger'));

test('全部重复分区连续新增时定位新条目，保存接线保留且焦点不引起额外滚动', () => {
  for (const section of schema.RESUME_EDITOR_SCHEMA.filter(section => section.repeatable)) {
    const events = [];
    const state = { [section.id]: [{ existing: true }, { existing: true }] };
    let handler;
    let rendered = false;
    const context = vm.createContext({
      RESUME_EDITOR_SCHEMA: schema.RESUME_EDITOR_SCHEMA, state,
      makeItem: () => ({ added: true }),
      render() { rendered = true; events.push('render'); },
      scheduleSave() { events.push('save'); },
      form: { addEventListener(_event, fn) { handler = fn; } },
      document: {
        querySelector() { throw new Error('新增不能滚动到分区标题'); },
        getElementById(id) {
          assert.equal(id, `section-${section.id}`);
          assert.ok(rendered);
          return { querySelector(selector) {
            const index = state[section.id].length - 1;
            assert.equal(selector, `[data-resume-item-index="${index}"]`);
            assert.equal(state[section.id][index].added, true);
            return {
              querySelector(selector) {
                assert.match(selector, /:not\(:disabled\)/);
                return { focus(options) {
                  assert.equal(options.preventScroll, true);
                  events.push('focus');
                } };
              },
              scrollIntoView(options) {
                assert.equal(options.block, 'start');
                events.push('scroll');
              }
            };
          } };
        }
      }
    });
    vm.runInContext(positioning, context);
    for (let count = 0; count < 2; count++) {
      rendered = false;
      handler({ target: { closest: () => ({ dataset: { action: 'add', section: section.id } }) } });
    }
    assert.equal(state[section.id].length, 4, section.id);
    assert.deepEqual(events, ['render', 'save', 'focus', 'scroll', 'render', 'save', 'focus', 'scroll']);
  }
});

test('条目标识使用原始索引，教育排序和自定义信息均可准确定位新增记录', () => {
  const context = vm.createContext({
    ...schema, state: {}, escapeHtml: String, renderControl: () => '',
  });
  vm.runInContext(app.slice(app.indexOf('function makeItem('), app.indexOf('function escapeHtml(')), context);
  vm.runInContext(app.slice(app.indexOf('function renderFieldLabel('), app.indexOf('function render()')), context);
  for (const section of schema.RESUME_EDITOR_SCHEMA.filter(section => section.repeatable)) {
    const items = [context.makeItem(section), context.makeItem(section), context.makeItem(section)];
    if (section.id === 'education') {
      items[0].dateRange.startDate = '2024-09-01';
      items[1].dateRange.startDate = '2020-09-01';
    }
    context.state[section.id] = items;
    const html = context.renderSection(section);
    const indices = [...html.matchAll(/<article[^>]*data-resume-item-index="(\d+)"/g)].map(match => Number(match[1]));
    assert.deepEqual(indices, section.id === 'education' ? [1, 0, 2] : [0, 1, 2]);
  }
});

test('全部重复分区删除首条、中间和末条后定位视觉相邻记录，教育排序不串条', () => {
  for (const section of schema.RESUME_EDITOR_SCHEMA.filter(section => section.repeatable)) {
    for (const displayIndex of [0, 1, 2]) {
      const items = ['2024-09-01', '2020-09-01', '2022-09-01'].map((date, id) => ({ id, dateRange: { startDate: date } }));
      const displayed = section.customRows ? [...items] : schema.sortRepeatableItems(section, items);
      const removed = displayed[displayIndex];
      const neighbor = displayed[displayIndex + 1] ?? displayed[displayIndex - 1];
      const index = items.indexOf(removed);
      let handler;
      const events = [];
      const context = vm.createContext({
        ...schema, state: { [section.id]: items },
        form: { addEventListener(_event, fn) { handler = fn; } },
        render() { events.push('render'); }, scheduleSave() { events.push('save'); },
        document: {
          querySelector() { throw new Error('删除不能滚动到分区标题'); },
          getElementById(id) {
            assert.equal(id, `section-${section.id}`);
            return { querySelector(selector) {
              assert.equal(selector, `[data-resume-item-index="${items.indexOf(neighbor)}"]`);
              return {
                querySelector: () => ({ focus(options) {
                  assert.equal(options.preventScroll, true); events.push('focus');
                } }),
                scrollIntoView(options) { assert.equal(options.block, 'start'); events.push('scroll'); }
              };
            } };
          }
        }
      });
      vm.runInContext(positioning, context);
      handler({ target: { closest: () => ({ dataset: { action: 'remove', section: section.id, index: String(index) } }) } });
      assert.equal(items.length, 2);
      assert.ok(!items.includes(removed));
      assert.deepEqual(events, ['render', 'save', 'focus', 'scroll']);
    }
  }
});

test('删除后没有条目时定位添加按钮，自定义信息仍至少保留一条', () => {
  for (const custom of [false, true]) {
    const section = custom ? schema.CUSTOM_RESUME_SECTION : schema.RESUME_SCHEMA.find(item => item.repeatable);
    const items = [{}];
    let handler;
    const events = [];
    const context = vm.createContext({
      ...schema, state: { [section.id]: items },
      form: { addEventListener(_event, fn) { handler = fn; } },
      render() { events.push('render'); }, scheduleSave() { events.push('save'); },
      document: { getElementById: () => ({ querySelector(selector) {
        assert.equal(selector, 'button[data-action="add"]');
        return { focus(options) { assert.equal(options.preventScroll, true); events.push('focus'); },
          scrollIntoView() { events.push('scroll'); } };
      } }) }
    });
    vm.runInContext(positioning, context);
    handler({ target: { closest: () => ({ dataset: { action: 'remove', section: section.id, index: '0' } }) } });
    assert.equal(items.length, custom ? 1 : 0);
    assert.deepEqual(events, custom ? [] : ['render', 'save', 'focus', 'scroll']);
  }
});

test('定位容错允许条目或字段不存在，条目仍预留动态顶栏高度', async () => {
  const context = vm.createContext({ document: { getElementById: () => null } });
  vm.runInContext(positioning.slice(0, positioning.indexOf('form.addEventListener')), context);
  assert.doesNotThrow(() => context.revealResumeItem('missing', 0));
  let scrolled = false;
  context.document.getElementById = () => ({ querySelector: () => ({
    querySelector: () => null, scrollIntoView: () => { scrolled = true; }
  }) });
  context.revealResumeItem('empty', 0);
  assert.equal(scrolled, true);
  const css = await readFile(new URL('../styles.css', import.meta.url), 'utf8');
  assert.match(css, /\.experience-item, \.custom-item\s*\{\s*scroll-margin-top: calc\(var\(--app-header-height\) \+ 20px\)/);
});
