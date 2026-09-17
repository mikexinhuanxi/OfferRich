(() => {
if (globalThis.OfferSiteMappings) return;
const STORAGE_KEY = 'offerSiteFieldMappings';
const clean = value => String(value || '').normalize('NFKC').replace(/\s+/g, ' ').trim().slice(0, 160);
function signature(metadata) {
  return JSON.stringify(['sectionContext', 'label', 'ariaLabel', 'placeholder', 'controlType', 'inputType', 'multiple', 'rootContext'].map(key => clean(metadata?.[key])));
}
function shape(targets) { return JSON.stringify(targets.map(target => signature(target.metadata)).sort()); }
function site(url) { const parsed = new URL(url); return parsed.origin + parsed.pathname; }
function fieldRef(entry) { return { sectionId: entry.sectionId, fieldId: entry.fieldId, subfield: entry.key.split('.').length > 3 ? entry.key.split('.').at(-1) : '' }; }
function matchesRef(entry, ref) { const own = fieldRef(entry); return own.sectionId === ref.sectionId && own.fieldId === ref.fieldId && own.subfield === ref.subfield; }
function makeRule(url, targets, target, entry) {
  return { site: site(url), shape: shape(targets), signature: signature(target.metadata), field: fieldRef(entry), updatedAt: Date.now() };
}
function lookup(rules, url, targets) {
  const currentSite = site(url); const currentShape = shape(targets);
  return rules.filter(rule => rule && rule.site === currentSite && rule.shape === currentShape && typeof rule.signature === 'string' && rule.field);
}
function put(rules, rule) {
  return [...rules.filter(item => !(item.site === rule.site && item.signature === rule.signature)), rule].slice(-200);
}
function load() {
  return new Promise(resolve => chrome.storage.local.get([STORAGE_KEY], result => resolve(Array.isArray(result?.[STORAGE_KEY]) ? result[STORAGE_KEY] : [])));
}
function save(rules) {
  return new Promise((resolve, reject) => chrome.storage.local.set({ [STORAGE_KEY]: rules }, () => {
    const error = chrome.runtime.lastError; error ? reject(new Error(error.message)) : resolve();
  }));
}
globalThis.OfferSiteMappings = Object.freeze({ STORAGE_KEY, signature, shape, site, fieldRef, matchesRef, makeRule, lookup, put, load, save });
})();
