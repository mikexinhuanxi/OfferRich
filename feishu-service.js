(() => {
'use strict';
const CACHE_KEY = 'offerFeishuCache', STATUS_KEY = 'offerFeishuStatus';
function createService({ vault, checkSeparation = async () => {}, get, set, remove, hasPermission, clientFactory = (config, options) => globalThis.OfferFeishu.createClient(config, options),
  uuid = () => crypto.randomUUID(), keepAlive = () => () => {} }) {
  const F = globalThis.OfferFeishu;
  let queue = Promise.resolve(), controller;
  const serial = work => {
    const result = queue.then(async () => {
      const stop = keepAlive();
      try { return await work(); } finally { stop(); }
    });
    queue = result.catch(() => {}); return result;
  };
  const cancel = () => controller?.abort();
  async function requirePermission() {
    if (!await hasPermission()) throw new Error('飞书访问权限尚未授权，请在岗位共享页点击「检查连接」并允许访问。');
  }
  async function state() {
    const config = await vault.get();
    const values = await get([CACHE_KEY, STATUS_KEY]);
    const cached = values[CACHE_KEY];
    // Old cached records may still carry positions and progress. Never expose
    // those fields, including while offline.
    const cache = cached ? { base: cached.base, table: cached.table, at: cached.at,
      rows: (cached.rows || []).map(({ remoteId, owner, id, name, company, createdAt, updatedAt }) => ({ remoteId, owner, id, name, company, createdAt, updatedAt })) } : null;
    return { config: config ? { appId: config.appId, name: config.name, base: config.base, table: config.table,
      owner: config.owner, shareCollected: config.shareCollected === true, url: config.url, disconnecting: config.disconnecting === true, hasSecret: Boolean(config.secret) } : null,
      cache, status: values[STATUS_KEY] || {} };
  }
  function withSavedSecret(payload, old) {
    return { ...payload, secret: payload.secret || (payload.appId === old?.appId ? old?.secret : '') };
  }
  // 独立于连接任务。检查不能改动已有共享配置、缓存或同步状态。
  async function inspect(payload) {
    await requirePermission();
    const old = await vault.get();
    const config = { ...F.parseTarget(payload.target), ...F.appCredentials(withSavedSecret(payload, old)) };
    await checkSeparation(config);
    controller = new AbortController();
    const signal = controller.signal;
    const timer = setTimeout(cancel, 45000);
    try {
      const result = await clientFactory(config, { signal }).inspectSharing();
      if (signal.aborted) throw new Error('检查已中止，请重新检查连接。');
      return result;
    } catch (error) {
      const code = error.feishuCode;
      if (code === 99991672) error.code = 'CHECK_SCOPE';
      else if ([91403, 1254302, 1254304].includes(code)) error.code = 'CHECK_TABLE';
      else if ([1254004, 1254040, 1254041].includes(code)) error.code = 'CHECK_BASE';
      else if (error.authFailed && !['FEISHU_POLICY', 'FEISHU_QUOTA'].includes(error.code)) error.code = 'CHECK_APP';
      throw error;
    } finally { clearTimeout(timer); controller = null; }
  }
  async function work(config, { withdraw = false } = {}) {
    await requirePermission();
    controller = new AbortController();
    const timeout = setTimeout(() => controller?.abort(), 90000);
    const signal = controller.signal;
    try {
      await set({ [STATUS_KEY]: { busy: true, at: Date.now(), message: withdraw ? '正在撤回自己的共享记录并退出…' : '正在同步公司清单…' } });
      const client = clientFactory(config, { signal });
      await client.validateTable();
      let records = await client.records();
      const local = withdraw ? {} : await get(['offerCompanyBookmarks']);
      if (!withdraw && !Array.isArray(local.offerCompanyBookmarks) && local.offerCompanyBookmarks !== undefined) throw new Error('本地投递清单格式异常，已停止同步以保护共享记录。');
      if (!withdraw && local.offerCompanyBookmarks === undefined && records.some(record => F.remoteRow(record)?.owner === config.owner)) throw new Error('未读取到本地投递清单，已停止同步，避免误删自己的共享记录。');
      const bookmarks = withdraw ? [] : (local.offerCompanyBookmarks || []);
      const plan = F.planSync(bookmarks, records, config);
      if (plan.total > 3000 || records.length + plan.create.length - plan.remove.length > 3000) throw new Error('共享表预计超过本版处理上限（3,000条），请减少共享范围或拆分好友小组。');
      await client.apply(plan);
      if (plan.create.length || plan.update.length || plan.remove.length) records = await client.records();
      if (signal.aborted) throw new Error('操作已取消。');
      const cache = { base: config.base, table: config.table, at: Date.now(), rows: records.map(F.remoteRow).filter(Boolean) };
      await set({ [CACHE_KEY]: cache, [STATUS_KEY]: { busy: false, at: Date.now(), message: withdraw ? '自己的共享记录已撤回。' : '同步完成。' } });
      return { count: cache.rows.length };
    } catch (error) {
      await set({ [STATUS_KEY]: { busy: false, at: Date.now(), message: error.message, failed: true, quota: error.code === 'FEISHU_QUOTA', policy: error.code === 'FEISHU_POLICY' } });
      throw error;
    } finally { clearTimeout(timeout); controller = null; }
  }
  return {
    state, cancel, inspect: payload => serial(() => inspect(payload)),
    invite: async () => {
      const config = await vault.get();
      if (!config) throw new Error('请先连接共享表，再复制连接配置。');
      await checkSeparation(config);
      return { invitation: await F.connectionInvitation(config) };
    },
    connect: payload => serial(async () => {
      await requirePermission();
      const old = await vault.get();
      const next = F.credentials(withSavedSecret(payload, old));
      const target = F.parseTarget(payload.target);
      // Invitation App ID is a public suggestion; it never overrides submitted credentials.
      const config = { ...target, ...next, shareCollected: payload.shareCollected === true, owner: '' };
      await checkSeparation(config);
      // Setup makes only a dedicated new table; existing user tables are never adopted.
      await set({ [STATUS_KEY]: { busy: true, at: Date.now(), message: '正在检查并初始化飞书共享表…' } });
      controller = new AbortController();
      const timer = setTimeout(() => controller?.abort(), 60000);
      try { await clientFactory(config, { signal: controller.signal }).setup(); if (controller.signal.aborted) throw new Error('连接已取消。'); }
      catch (error) { await set({ [STATUS_KEY]: { busy: false, failed: true, at: Date.now(), message: error.message, quota: error.code === 'FEISHU_QUOTA', policy: error.code === 'FEISHU_POLICY' } }); throw error; }
      finally { clearTimeout(timer); controller = null; }
      // The member belongs to this browser and table, independently of the app credentials.
      config.owner = old?.base === config.base && old?.table === config.table ? old.owner : uuid();
      await vault.save(config);
      if (old?.base !== config.base || old?.table !== config.table) await remove(CACHE_KEY);
      await set({ [STATUS_KEY]: { busy: false, at: Date.now(), message: '连接成功，首次同步即将开始。' } });
      return state();
    }),
    sync: ({ automatic = false } = {}) => {
      if (controller && !automatic) return state();
      return serial(async () => {
      const config = await vault.get();
      if (!config) { if (automatic) return {}; throw new Error('请先连接飞书共享表格。'); }
      if (config.disconnecting) { if (automatic) return {}; throw new Error('撤回退出尚未完成，请重试「撤回并退出共享」，或重新连接恢复共享。'); }
      const values = await get([STATUS_KEY]);
      if (automatic && (values[STATUS_KEY]?.quota || values[STATUS_KEY]?.policy)) return {};
      // Every connected member contributes. Ignore the obsolete enabled flag,
      // and sync their companies when refreshing friends as well.
      await work(config); return state();
    }); },
    withdraw: () => { cancel(); return serial(async () => {
      const config = await vault.get(); if (!config) throw new Error('尚未连接共享表。');
      // Persist exit intent before deletion. A failed or interrupted withdrawal
      // must not re-upload rows on startup; keep credentials only for retry.
      await vault.save({ ...config, disconnecting: true });
      await work(config, { withdraw: true });
      await vault.clear(); await remove(CACHE_KEY);
      await set({ [STATUS_KEY]: { busy: false, at: Date.now(), message: '自己的共享记录已撤回，已退出共享。' } });
      return state();
    }); },
    forget: () => { cancel(); return serial(async () => { await vault.clear(); await remove([CACHE_KEY, STATUS_KEY]); return state(); }); }
  };
}
globalThis.OfferFeishuService = { CACHE_KEY, STATUS_KEY, createService };
})();
