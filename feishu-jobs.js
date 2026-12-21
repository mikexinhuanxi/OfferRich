(() => {
'use strict';
const JOB_KEY = 'offerFeishuJob';
const INTERRUPTED = '上次共享操作未完成，后台现已恢复。已完成的飞书操作可能保留，手动重试时会先核对记录。';
function createJobs({ service, get, set }) {
  let current = null, queue = Promise.resolve();
  async function readState() {
    const result = await service.state();
    const saved = await get([JOB_KEY]);
    let job = current || saved[JOB_KEY];
    if (!current && job?.phase === 'running') {
      job = { ...job, phase: 'interrupted', message: INTERRUPTED, finishedAt: Date.now() };
      await set({ [JOB_KEY]: job, offerFeishuStatus: { busy: false, failed: true, at: Date.now(), message: INTERRUPTED } });
      result.status = { busy: false, failed: true, message: INTERRUPTED };
    }
    // Old interruptions survive extension reloads. Migrate their instructions
    // once; a successful STATE response means the background is reachable now.
    if (job?.phase === 'interrupted' && job.message !== INTERRUPTED) {
      const previousMessage = job.message;
      job = { ...job, message: INTERRUPTED };
      const values = { [JOB_KEY]: job };
      if (result.status?.message === previousMessage) {
        result.status = { ...result.status, busy: false, message: INTERRUPTED };
        values.offerFeishuStatus = result.status;
      }
      await set(values);
    }
    return { ...result, job: job || null };
  }
  async function accept(type, payload, action) {
    const id = payload.operationId;
    if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{8,100}$/.test(id)) throw new Error('操作标识无效，请重新打开岗位共享页。');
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
  function serial(work) {
    const result = queue.then(work);
    queue = result.catch(() => {});
    return result;
  }
  const state = () => serial(readState);
  const start = (type, payload, action) => serial(() => accept(type, payload, action));
  return { state, start };
}
globalThis.OfferFeishuJobs = { JOB_KEY, INTERRUPTED, createJobs };
})();
