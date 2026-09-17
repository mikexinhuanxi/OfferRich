(() => {
if (globalThis.OfferControlAdapters) return;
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
function create(h) {
  return [
    { id: 'checkbox-group', matches: target => target.kind === 'checkbox-group', read: target => target.elements.filter(h.checked).map(h.optionLabel), fill: async (target, entry, operation) => {
      const wanted = values(entry.value);
      const selected = wanted.map(value => target.elements.filter(option => h.optionMatches(option, value)));
      if (selected.some(options => options.length !== 1)) return false;
      await h.beforeWrite(target, operation);
      const wantedNodes = new Set(selected.flat());
      for (const option of target.elements) {
        if (h.checked(option) !== wantedNodes.has(option)) await h.click(h.surface(option), operation);
      }
      return h.verify({ ...target, expectedValues: wanted }, entry.value, 1400, operation);
    } },
    { id: 'native-select', matches: target => target.kind === 'select', read: target => Array.from(target.element.selectedOptions || []).map(h.optionLabel), fill: async (target, entry, operation) => {
      const element = target.element;
      const wanted = element.multiple ? values(entry.value) : [entry.regionParts?.length > 1 ? entry.regionParts.at(-1) : entry.value];
      const choices = wanted.map(value => Array.from(element.options).filter(option => !option.disabled && !option.parentElement?.disabled && h.optionMatches(option, value)));
      if (!wanted.length || choices.some(options => options.length !== 1)) return false;
      await h.beforeWrite(target, operation);
      if (element.multiple) {
        const selected = new Set(choices.flat());
        for (const option of element.options) option.selected = selected.has(option);
      } else h.setValue(element, choices[0][0].value, operation);
      h.events(element, operation);
      return h.verify({ ...target, expectedValues: element.multiple ? wanted : undefined }, element.multiple ? entry.value : choices[0][0].value, 1400, operation);
    } },
    { id: 'radio', matches: target => target.kind === 'radio', read: h.read, fill: (target, entry, operation) => h.radio(target, entry.value, operation) },
    { id: 'checkbox', matches: target => target.kind === 'checkbox', read: h.read, fill: h.checkbox },
    { id: 'custom-date', matches: (target, entry) => entry.fieldType === 'date' && h.dateSurface(target.element), read: h.read, fill: (target, entry, operation) => h.date(target, entry.value, operation) },
    { id: 'custom-multiple', matches: target => h.multiple(target), read: h.readMultiple, fill: h.fillMultiple },
    { id: 'custom-select', matches: (target, entry) => h.customSelect(target, entry), read: h.read, fill: h.select },
    { id: 'text', matches: () => true, read: h.read, fill: h.text }
  ];
}
globalThis.OfferControlAdapters = Object.freeze({ create, values, sameSet });
})();
