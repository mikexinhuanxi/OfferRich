(() => {
if (globalThis.OfferControlAdapters) return;
// 组件由页面结构决定，与招聘系统域名无关。内部查询输入和选中值属于同一个任务。
const SELECT_SELECTOR = '.ant-select,.ant-cascader,.el-select,.el-cascader,.ivu-select,.ivu-cascader,.arco-select,.semi-select,.semi-cascader,.t-select,.vxe-select';
const TRIGGER_SELECTOR = '.ant-select-selector,.ant-select-selection,.el-select__wrapper,.el-input__inner,.ivu-select-selection,.arco-select-view,.semi-select-selection,.component-container';
const SELECTION_SELECTOR = [
  '.ant-select-selection-selected-value', '.ant-cascader-picker-label', '.ant-select-selection-item',
  '.el-select__selected-item', '.el-select__tags-text', '.semi-select-selection-text', '.semi-cascader-selection',
  '.ivu-select-selected-value', '.arco-select-view-value', '.phoenix-select__tipEle',
  '[class*="selection-item"]', '[class*="selected-value"]', '[data-selected-value]', '[aria-selected="true"]'
].join(',');
const FIELD_ERRORS = '.ant-form-item-explain-error,.ant-form-explain,.el-form-item__error,.semi-form-field-error-message,.form-item__error,.arco-form-message-error,.invalid-feedback,[role="alert"]';
function selectionTrigger(surface, visible) {
  const triggers = Array.from(surface.querySelectorAll(TRIGGER_SELECTOR)).filter(visible);
  const outer = triggers.filter(node => !triggers.some(other => node !== other && other.contains(node)));
  return outer.length === 1 ? outer[0] : surface;
}
function invalidControl(element) {
  return !element?.isConnected || element.getAttribute('aria-invalid') === 'true' || element.validity?.valid === false;
}
function invalidField(target, field, visible, pendingMessage) {
  const element = target.element;
  if (invalidControl(element) || field?.getAttribute('aria-invalid') === 'true' || element.closest('.phoenix-select--error')) return true;
  if (target.kind === 'combobox' && Array.from(element.querySelectorAll('input,[role="combobox"]'))
    .some(node => node.type !== 'hidden' && !node.closest('[role="listbox"]') && invalidControl(node))) return true;
  if (target.elements?.some(invalidControl)) return true;
  return Array.from(field?.querySelectorAll(FIELD_ERRORS) || []).some(node =>
    visible(node) && String(node.textContent || '').trim() && !pendingMessage?.(node));
}
function values(value) {
  return (Array.isArray(value) ? value : String(value ?? '').split(/[,，;；\n]/)).map(item => String(item).trim()).filter(Boolean);
}
function sameSet(actual, expected, equal = (a, b) => a === b) {
  if (actual.length !== expected.length) return false;
  const remaining = [...expected];
  return actual.every(value => {
    const index = remaining.findIndex(item => equal(value, item));
    if (index < 0) return false;
    remaining.splice(index, 1); return true;
  });
}
const FAILURE_MESSAGES = Object.freeze({
  FIELD_AMBIGUOUS: '字段或经历归属不明确，请指定对应资料',
  CHOICE_PANEL_OPEN: '有尚未处理或归属不明的选择窗口，请先手动关闭后再继续',
  POPUP_NOT_CLOSED: '选择窗口未关闭，请先手动处理再继续',
  POPUP_NOT_FOUND: '已尝试展开，但无法确认对应弹层',
  OPTIONS_NOT_LOADED: '弹层已找到，但选项尚未就绪',
  OPTION_NOT_FOUND: '未找到目标选项，可能未加载或不在当前列表中',
  OPTION_AMBIGUOUS: '存在多个同名候选，未自动选择',
  CLICK_NOT_EFFECTIVE: '已点击选项，但页面未确认选中',
  VERIFY_FAILED: '页面最终值未通过验证',
  CONTROL_UNAVAILABLE: '控件不可用或已消失'
});
function failure(code, driver = '') {
  const error = new Error(FAILURE_MESSAGES[code] || FAILURE_MESSAGES.VERIFY_FAILED);
  error.name = 'FillError'; error.code = code; error.driver = driver;
  return error;
}
// 驱动决定操作差异；页面 DOM 与取消机制由引擎注入。
function createSelectDrivers(h) {
  const generic = {
    id: 'generic-select', detect: () => true,
    open: h.open, locatePopup: h.locatePopup, waitOptions: h.waitOptions,
    search: async () => null, scroll: h.scroll,
    select: h.select, verify: h.verify, retry: async () => false
  };
  const searchable = { ...generic, id: 'searchable-select', detect: h.searchable, search: h.search };
  const semi = { ...searchable, id: 'semi-select', detect: h.semi, retry: h.retrySemi };
  return [semi, searchable, generic];
}
function create(h) {
  return [
    { id: 'checkbox-group', matches: target => target.kind === 'checkbox-group', read: target => target.elements.filter(h.checked).map(h.optionLabel), fill: async (target, entry, operation) => {
      const wanted = values(entry.value);
      const selected = wanted.map(value => target.elements.filter(option => h.optionMatches(option, value)));
      if (!wanted.length || selected.some(options => options.length !== 1)) return false;
      const wantedNodes = new Set(selected.flat());
      const changes = target.elements.filter(option => h.checked(option) !== wantedNodes.has(option));
      if (wantedNodes.size !== wanted.length || changes.some(option => h.disabled?.(option))) return false;
      for (const option of changes) {
        await h.beforeWrite(target, operation);
        if (h.disabled?.(option)) return false;
        if (h.checked(option) !== wantedNodes.has(option)) await h.click(h.surface(option), operation);
      }
      return h.verify({ ...target, expectedValues: wanted }, entry.value, 1400, operation);
    } },
    { id: 'native-select', matches: target => target.kind === 'select', read: target => Array.from(target.element.selectedOptions || []).map(h.optionLabel), fill: async (target, entry, operation) => {
      const element = target.element;
      const wanted = element.multiple ? values(entry.value) : [entry.regionParts?.length > 1 ? entry.regionParts.at(-1) : entry.value];
      const choices = wanted.map(value => Array.from(element.options).filter(option => !option.disabled && !option.parentElement?.disabled && h.optionMatches(option, value)));
      if (!wanted.length || choices.some(options => options.length === 0)) throw failure('OPTION_NOT_FOUND', 'native-select');
      if (choices.some(options => options.length > 1) || new Set(choices.flat()).size !== wanted.length) throw failure('OPTION_AMBIGUOUS', 'native-select');
      // 同一编码可能对应多个文案，设置 select.value 会选到第一个，不能盲写。
      if (!element.multiple && Array.from(element.options).filter(option => option.value === choices[0][0].value).length !== 1) throw failure('OPTION_AMBIGUOUS', 'native-select');
      await h.beforeWrite(target, operation);
      if (choices.flat().some(option => !Array.from(element.options).includes(option) || option.disabled || option.parentElement?.disabled)) throw failure('CONTROL_UNAVAILABLE', 'native-select');
      if (element.multiple) {
        const selected = new Set(choices.flat());
        for (const option of element.options) option.selected = selected.has(option);
      } else h.setValue(element, choices[0][0].value, operation);
      h.events(element, operation);
      return h.verify({ ...target, expectedValues: element.multiple ? wanted : undefined }, element.multiple ? entry.value : wanted[0], 1400, operation);
    } },
    { id: 'radio', matches: target => target.kind === 'radio', read: h.read, fill: (target, entry, operation) => h.radio(target, entry.value, operation) },
    { id: 'checkbox', matches: target => target.kind === 'checkbox', read: h.read, fill: h.checkbox },
    { id: 'custom-date', matches: (target, entry) => entry.fieldType === 'date' && h.dateSurface(target.element), read: h.read, fill: (target, entry, operation) => h.date(target, entry.value, operation) },
    { id: 'custom-multiple', matches: target => h.multiple(target), read: h.readMultiple, fill: h.fillMultiple },
    { id: 'custom-select', matches: (target, entry) => h.customSelect(target, entry), read: h.read, fill: h.select },
    { id: 'text', matches: () => true, read: h.read, fill: h.text }
  ];
}
globalThis.OfferControlAdapters = Object.freeze({ create, values, sameSet, failure, FAILURE_MESSAGES, createSelectDrivers,
  SELECT_SELECTOR, SELECTION_SELECTOR, selectionTrigger, invalidField });
})();
