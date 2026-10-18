import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';

const app = await readFile(new URL('../app.js', import.meta.url), 'utf8');
function harness({ cache = [1, 2, 3], defaultIcon = [9, 9], failDefault = false, granted = true } = {}) {
  const calls = [];
  const status = { hidden: true, textContent: '' };
  const context = vm.createContext({
    URL, Uint8Array,
    chrome: { runtime: { getURL: path => `chrome-extension://test-id${path}` },
      permissions: { contains(query, done) { assert.deepEqual([...query.permissions], ['favicon']); done(granted); } } },
    document: { querySelector() { return status; } },
    async fetch(url, options) {
      calls.push({ url, options });
      const isDefault = new URL(url).searchParams.get('pageUrl').includes('offerrich-favicon-missing.invalid');
      if (isDefault && failDefault) throw new Error('default lookup unavailable');
      return { ok: true, arrayBuffer: async () => Uint8Array.from(isDefault ? defaultIcon : cache).buffer };
    }
  });
  vm.runInContext(app.slice(app.indexOf('function escapeHtml('), app.indexOf('function getOptions(')), context);
  vm.runInContext(app.slice(app.indexOf('function bookmarkFaviconUrl('), app.indexOf('function renderCard(')), context);
  const image = () => {
    const classes = new Set();
    return { src: context.bookmarkFaviconUrl('https://jobs.example.com/position?a=1'),
      dataset: { siteIcon: 'https://jobs.example.com/favicon.ico' }, hidden: true, removed: false,
      parentElement: { classList: { add: value => classes.add(value), remove: value => classes.delete(value), contains: value => classes.has(value) } },
      remove() { this.removed = true; }
    };
  };
  return { context, image, calls, status };
}

test('有缓存的站点图标无需Canvas读像素，并且多条记录共用一次默认图读取', async () => {
  const { context, image, calls } = harness();
  const icons = [image(), image()];
  await Promise.all(icons.map(icon => context.revealBookmarkFavicon(icon)));
  for (const icon of icons) {
    assert.equal(icon.hidden, false);
    assert.equal(icon.removed, false);
    assert.equal(icon.parentElement.classList.contains('has-favicon'), true);
    assert.match(icon.src, /^chrome-extension:/);
  }
  assert.equal(calls.filter(call => call.url.includes('offerrich-favicon-missing.invalid')).length, 1);
  assert.ok(calls.every(call => call.options.credentials === 'omit'));
});

test('浏览器缺缓存返回默认PNG时尝试原网站favicon，加载成功后显示', async () => {
  const { context, image } = harness({ cache: [9, 9] });
  const icon = image();
  await context.revealBookmarkFavicon(icon);
  assert.equal(icon.src, 'https://jobs.example.com/favicon.ico');
  assert.equal(icon.hidden, true);
  assert.equal(icon.dataset.siteIcon, undefined);
  await context.revealBookmarkFavicon(icon);
  assert.equal(icon.hidden, false);
  assert.equal(icon.parentElement.classList.contains('has-favicon'), true);
});

test('默认图读取失败不会阻断所有岗位，仍分别尝试原站图标', async () => {
  const { context, image } = harness({ failDefault: true });
  const icons = [image(), image()];
  await Promise.all(icons.map(icon => context.revealBookmarkFavicon(icon)));
  for (const icon of icons) {
    assert.equal(icon.src, 'https://jobs.example.com/favicon.ico');
    await context.revealBookmarkFavicon(icon);
    assert.equal(icon.hidden, false);
    assert.equal(icon.removed, false);
  }
});

test('浏览器接口和原站都失败后保留原头像，不循环请求', () => {
  const { context, image } = harness();
  const icon = image();
  icon.parentElement.classList.add('has-favicon');
  context.tryNextBookmarkFavicon(icon);
  assert.equal(icon.parentElement.classList.contains('has-favicon'), false);
  assert.equal(icon.removed, false);
  context.tryNextBookmarkFavicon(icon);
  assert.equal(icon.removed, true);
  assert.equal(icon.hidden, true);
});

test('无链接保留首字，原站兜底仅用HTTP(S) origin且不带岗位路径或凭据', () => {
  const { context } = harness();
  assert.match(context.bookmarkIconMarkup({ company: '甲公司' }), />甲<\/span>/);
  assert.doesNotMatch(context.bookmarkIconMarkup({ company: '甲公司' }), /<img/);
  const html = context.bookmarkIconMarkup({ company: '甲公司', url: 'https://jobs.example.com/job?id=1&team=研发' });
  assert.match(html, /data-site-icon="https:\/\/jobs.example.com\/favicon.ico"/);
  assert.match(html, /referrerpolicy="no-referrer"/);
  assert.equal(context.bookmarkSiteIconUrl('https://user:pass@jobs.example.com/job?key=a'), 'https://jobs.example.com/favicon.ico');
  for (const url of ['javascript:alert(1)', 'data:image/png,test', 'file:///tmp/favicon', 'invalid']) {
    assert.equal(context.bookmarkFaviconUrl(url), '');
    assert.equal(context.bookmarkSiteIconUrl(url), '');
  }
});

test('尚未重新加载扩展导致favicon权限缺失时给出明确指引', () => {
  const missing = harness({ granted: false });
  missing.context.checkBookmarkFaviconPermission();
  assert.equal(missing.status.hidden, false);
  assert.match(missing.status.textContent, /扩展管理页重新加载/);
  const ready = harness();
  ready.context.checkBookmarkFaviconPermission();
  assert.equal(ready.status.hidden, true);
});
