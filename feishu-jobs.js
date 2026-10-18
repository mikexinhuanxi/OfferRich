(() => {
'use strict';
const JOB_KEY = 'offerFeishuJob';
const INTERRUPTED = '插件后台在操作期间中断，请重新加载 OfferRich 并重新打开好友共享页，再手动重试。已完成的飞书操作可能保留，下次会先核对记录。';
function createJobs({ service, get, set }) {
  let current = null, queue = Promise.resolve();
  async function state() {
    const result = await service.state();
    const saved = await get([JOB_KEY]);
    let job = current || saved[JOB_KEY];
    if (!current && job?.phase === 'running') {
      job = { ...job, phase: 'interrupted', message: INTERRUPTED, finishedAt: Date.now() };
      await set({ [JOB_KEY]: job, offerFeishuStatus: { busy: false, failed: true, at: Date.now(), message: INTERRUPTED } });
      result.status = { busy: false, failed: true, message: INTERRUPTED };
    }
    return { ...result, job: job || null };
  }
  async function accept(type, payload, action) {
    const id = payload.operationId;
    if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{8,100}$/.test(id)) throw new Error('操作标识无效，请重新打开好友共享页。');
    const previous = current || (await get([JOB_KEY]))[JOB_KEY];
    if (previous?.id === id && previous.type === type) return { accepted: true, operationId: id };
    if (current?.phase === 'running') {
      throw new Error('另一项共享操作正在进行，请等待完成后重试。');
    }
    const job = { id, type, phase: 'running', startedAt: Date.now() }; current = job;
    try { await set({ [JOB_KEY]: job }); } catch (error) { current = null; throw error; }
    // Reply after accepting, not after all network calls. Progress queries are read-only.
    void Promise.resolve().then(() => action(payload)).then(
      () => { job.phase = 'done'; job.finishedAt = Date.now(); },
      error => { job.phase = 'failed'; job.message = error?.message || '共享操作失败，请重试。'; job.finishedAt = Date.now(); }
    ).then(() => set({ [JOB_KEY]: job })).catch(() => {});
    return { accepted: true, operationId: id };
  }
  function start(type, payload, action) {
    const result = queue.then(() => accept(type, payload, action));
    queue = result.catch(() => {});
    return result;
  }
  return { state, start };
}
globalThis.OfferFeishuJobs = { JOB_KEY, INTERRUPTED, createJobs };
})();
