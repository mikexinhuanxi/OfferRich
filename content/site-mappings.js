(() => {
if (globalThis.OfferSiteMappings) return;
const STORAGE_KEY = 'offerSiteFieldMappings';
const VERSION = 2;
const MAX_AGE = 90 * 24 * 60 * 60 * 1000;
const clean = value => String(value || '').normalize('NFKC').replace(/\s+/g, ' ').trim().slice(0, 160);
function signature(metadata) {
  return JSON.stringify(['sectionContext', 'label', 'ariaLabel', 'placeholder', 'controlType', 'inputType', 'multiple', 'rootContext'].map(key => clean(metadata?.[key])));
}
function shape(targets) { return JSON.stringify(targets.map(target => signature(target.metadata)).sort()); }
function site(url) {
  const parsed = new URL(url);
  if (!/^https?:$/.test(parsed.protocol)) throw new Error('当前页面不支持映射记忆');
  return parsed.origin + parsed.pathname;
}
function route(url) {
  const hash = new URL(url).hash;
  const path = /^#!?\//.test(hash) ? hash.replace(/^#!/, '#').split('?')[0] : '';
  let value = 2166136261;
  for (const char of path) value = Math.imul(value ^ char.charCodeAt(0), 16777619);
  return path ? (value >>> 0).toString(36) : '';
}
// Kept only in the active operation, never persisted or sent to AI.
function executionScope(url) {
  const parsed = new URL(url);
  return site(url) + parsed.search + (/^#!?\//.test(parsed.hash) ? parsed.hash : '');
}
function normalize(rule) {
  if (!rule || ![undefined, 1, VERSION].includes(rule.version) || typeof rule.site !== 'string'
    || typeof rule.shape !== 'string' || rule.shape.length > 500000
    || typeof rule.signature !== 'string' || rule.signature.length > 3000
    || !Number.isFinite(rule.updatedAt) || rule.updatedAt > Date.now() + 60000
    || Date.now() - rule.updatedAt > MAX_AGE) return null;
  try { if (site(rule.site) !== rule.site) return null; } catch { return null; }
  const field = rule.field;
  if (!field || !/^[A-Za-z][A-Za-z0-9]*$/.test(field.sectionId) || !/^[A-Za-z][A-Za-z0-9]*$/.test(field.fieldId)
    || typeof field.subfield !== 'string' || !/^[A-Za-z0-9]*$/.test(field.subfield)) return null;
  if (rule.version === VERSION && (typeof rule.route !== 'string' || !/^[a-z0-9]{0,12}$/.test(rule.route))) return null;
  return { version: rule.version || 1, site: rule.site, route: rule.route || '', shape: rule.shape,
    signature: rule.signature, field: { sectionId: field.sectionId, fieldId: field.fieldId, subfield: field.subfield }, updatedAt: rule.updatedAt };
}
function fieldRef(entry) { return { sectionId: entry.sectionId, fieldId: entry.fieldId, subfield: entry.key.split('.').length > 3 ? entry.key.split('.').at(-1) : '' }; }
function matchesRef(entry, ref) { const own = fieldRef(entry); return own.sectionId === ref.sectionId && own.fieldId === ref.fieldId && own.subfield === ref.subfield; }
function makeRule(url, targets, target, entry) {
  if (targets.filter(item => signature(item.metadata) === signature(target.metadata)).length !== 1)
    throw new Error('有多个相同结构的控件，无法唯一记住映射，请使用手动填写。');
  return { version: VERSION, site: site(url), route: route(url), shape: shape(targets), signature: signature(target.metadata), field: fieldRef(entry), updatedAt: Date.now() };
}
function lookup(rules, url, targets) {
  const currentSite = site(url); const currentShape = shape(targets);
  const candidates = rules.map(normalize).filter(rule => rule && rule.site === currentSite && rule.shape === currentShape && rule.route === route(url));
  return candidates.filter(rule => targets.filter(target => signature(target.metadata) === rule.signature).length === 1
    && candidates.filter(other => other.signature === rule.signature).length === 1);
}
function put(rules, rule) {
  return [...rules.filter(item => item && !(item.site === rule.site && (item.route || '') === (rule.route || '') && item.signature === rule.signature)), rule].slice(-200);
}
function load() {
  return new Promise((resolve, reject) => chrome.storage.local.get([STORAGE_KEY], result => {
    const error = chrome.runtime.lastError;
    if (error) return reject(new Error('读取本地映射失败：' + error.message));
    resolve((Array.isArray(result?.[STORAGE_KEY]) ? result[STORAGE_KEY] : []).map(normalize).filter(Boolean).slice(-200));
  }));
}
function write(rules) {
  return new Promise((resolve, reject) => chrome.storage.local.set({ [STORAGE_KEY]: rules }, () => {
    const error = chrome.runtime.lastError; error ? reject(new Error(error.message)) : resolve();
  }));
}
let tail = Promise.resolve();
let pending = 0;
function save(rules) {
  if (pending >= 20) return Promise.reject(new Error('本地保存请求过多，请稍后重试'));
  const snapshot = rules.map(normalize).filter(Boolean).slice(-200);
  pending++;
  const job = tail.then(async () => {
    for (let attempt = 0; attempt < 3; attempt++) {
      try { await write(snapshot); return; }
      catch (error) {
        if (attempt === 2 || /quota|invalidated/i.test(error.message)) throw new Error('本地映射未保存，请稍后重新点击保存：' + error.message);
        await new Promise(resolve => setTimeout(resolve, 150 * (attempt + 1)));
      }
    }
  }).finally(() => { pending--; });
  tail = job.catch(() => {});
  return job;
}
globalThis.OfferSiteMappings = Object.freeze({ STORAGE_KEY, VERSION, signature, shape, site, route, executionScope, normalize, fieldRef, matchesRef, makeRule, lookup, put, load, save });
})();
