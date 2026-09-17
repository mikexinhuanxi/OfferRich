(() => {
if (globalThis.OfferTaskPlanner) return;
function key(task) { return `${task.target.key || ''}|${task.entry.key}`; }
function reconcile(tasks, processed, completedEntries) {
  const seen = new Set();
  return tasks.filter(task => {
    const id = key(task);
    if (processed.has(id) || completedEntries.has(task.entry.key) || seen.has(id)) return false;
    seen.add(id); return true;
  }).sort((a, b) => Math.abs(a.target.top - b.target.top) > 4 ? a.target.top - b.target.top : a.target.left - b.target.left);
}
globalThis.OfferTaskPlanner = Object.freeze({ key, reconcile });
})();
