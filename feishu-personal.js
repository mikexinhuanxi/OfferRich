(() => {
'use strict';
const B = globalThis.OfferCompanyBookmarks, F = globalThis.OfferFeishu;
const STATUS = 'offerPersonalSyncStatus', BASELINE = 'offerPersonalSyncBaseline';
const ALARM = 'offerPersonalFeishuSync';
const scheduleName = 'OfferRich 面试与笔试';
const columns = [
  ['company', '公司名称', 1], ['position', '投递岗位', 1], ['location', '工作地点', 1],
  ['stage', '当前阶段', 3, B.STAGE_OPTIONS], ['phase', '记录状态', 3, B.PHASE_OPTIONS],
  ['applicationType', '投递类型', 3, B.APPLICATION_TYPE_OPTIONS],
  ['companyType', '企业类型', 3, B.COMPANY_TYPE_OPTIONS],
  ['createdAt', '收录时间', 5], ['url', '投递链接', 15]
];
const ID = '记录标识';
const schema = {
  name: 'OfferRich 个人投递记录', default_view_name: '全部岗位',
  fields: [...columns.map(([, field_name, type, choices]) => ({
    field_name, type, ...(choices ? { property: { options: choices.map(({ label }) => ({ name: label })) } } : {})
  })), { field_name: ID, type: 1 }]
};
const validId = value => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,160}$/.test(value);
const validRecord = value => validId(value) && value.startsWith('rec');
const validTime = value => Number.isSafeInteger(value) && value > 0 && value <= 8640000000000000;
function jobLink(value) {
  if (!value) return '';
  let url;
  try { url = new URL(value); } catch { return ''; }
  if (!/^https?:$/.test(url.protocol) || url.username || url.password) return '';
  url.hash = '';
  // Preserve job identifiers, never propagate arbitrary query strings from a signed-in page.
  for (const key of [...url.searchParams.keys()]) {
    if (!/^(?:id|job_?id|post_?id|position_?id|recruit_?id|job_?code|org_?id)$/i.test(key)) url.searchParams.delete(key);
  }
  return url.href.length <= 500 ? url.href : '';
}
function project(item) {
  const row = B.normalizeBookmark(item);
  return Object.fromEntries(columns.map(([key]) => [key, key === 'url' ? jobLink(row.url) : row[key]]));
}
function encode(key, value) {
  const [, , , choices] = columns.find(column => column[0] === key);
  if (choices) return choices.find(option => option.value === value)?.label ?? null;
  if (key === 'url') return value ? { link: value, text: '查看岗位' } : null;
  return value || null;
}
function decode(record, existing, now) {
  const row = {}, missing = new Set();
  for (const [key, name, type, choices] of columns) {
    const cell = record.fields[name];
    if (choices) {
      const label = F.cell(cell).trim();
      const option = choices.find(item => item.label === label);
      if (!option && (label || (cell != null && typeof cell !== 'string') || (existing && ['stage', 'phase'].includes(key)))) throw new Error(`请检查「${name}」选项`);
      row[key] = option?.value ?? (key === 'stage' ? 'collected' : key === 'phase' ? 'active' : '');
      if (!option && row[key]) missing.add(key);
    } else if (type === 5) {
      if (cell != null && !validTime(cell)) throw new Error('收录时间无效');
      row[key] = cell ?? existing?.createdAt ?? (validTime(record.created_time) ? record.created_time : now);
      if (cell == null) missing.add(key);
    } else if (type === 15) {
      row[key] = jobLink(cell?.link ?? cell);
      if (cell && !row[key]) throw new Error('请检查投递链接的协议、长度和登录信息');
    } else {
      const value = F.cell(cell).trim();
      if (value.length > 80 || (cell != null && typeof cell !== 'string' && !Array.isArray(cell))) throw new Error(`请检查「${name}」内容，最多 80 字`);
      row[key] = B.cleanText(value);
    }
  }
  if (!row.company) throw new Error('请填写公司名称');
  return { row, missing };
}
function assertSeparate(config, other) {
  if (!other) return;
  if (config.appId === other.appId) throw Object.assign(new Error('个人同步和岗位共享需要不同的应用编号（App ID），请分别创建应用，避免好友看到投递详情。'), { code: 'CHECK_SHARED_APP' });
  if (config.base === other.base) throw new Error('个人同步和岗位共享需要不同的多维表格，请另选一张表，避免好友看到投递详情。');
}

// Compare both sides with the last successful projection. Writes are sparse so that
// editing a different column during a sync does not overwrite that column.
function planSync(local, records, previous = [], resolution, now = Date.now()) {
  const locals = new Map(), remote = new Map(), byRecord = new Map();
  const pairs = new Map(previous.map(pair => [pair.id, pair]));
  const plan = { create: [], update: [], remove: [], conflicts: [], issues: [], pulled: 0, detached: 0, pending: 0 };
  for (const pair of previous) if (pair.recordId) byRecord.set(pair.recordId, pair.id);
  for (const item of local) {
    if (!validId(item?.id) || locals.has(item.id) || !item.company) throw new Error('本地记录缺少公司或唯一标识，请检查后重试。');
    locals.set(item.id, item);
  }
  for (const record of records) {
    const rid = record?.record_id;
    if (!validRecord(rid) || !record.fields || typeof record.fields !== 'object') throw new Error('飞书记录不完整，已停止同步。');
    const rawId = F.cell(record.fields[ID]).trim();
    const known = byRecord.get(rid);
    const id = rawId || known || 'bm_fs_' + rid;
    if (!validId(id) || (known && known !== id) || (pairs.get(id)?.recordId && pairs.get(id).recordId !== rid) || remote.has(id)) {
      throw new Error('飞书记录标识重复或被改动。请恢复原标识，复制新增的行请清空标识。');
    }
    remote.set(id, { record, rawId });
  }
  const nameKey = B.bookmarkJobKey;
  const names = new Set([...locals.values()].map(nameKey));
  const duplicateNames = new Set();
  // 先还原有标识的各轮投递，再检查手工新增行，避免飞书排序改变查重结果。
  const ordered = [...remote].sort(([, a], [, b]) => Number(Boolean(b.rawId)) - Number(Boolean(a.rawId)));
  for (const [id, { record, rawId }] of ordered) {
    const old = locals.get(id), pair = pairs.get(id);
    if (!old && pair) { plan.detached++; continue; }
    if (!old && !rawId && columns.every(([, name]) => !record.fields[name])) continue;
    let decoded;
    try { decoded = decode(record, old, now); }
    catch (error) { plan.issues.push(`${F.cell(record.fields['公司名称']).slice(0, 40) || record.record_id} · ${error.message}`); continue; }
    const { row: right, missing } = decoded;
    const left = old && project(old), merged = {}, fields = {}, patch = {};
    for (const [key, name] of columns) {
      const base = pair?.values[key];
      let value = right[key];
      if (left && left[key] !== right[key]) {
        if (right[key] === base) value = left[key];
        else if (left[key] !== base) {
          const conflict = { id, key, name, title: [left.company, left.position, B.bookmarkRoundLabel(left)].filter(Boolean).join(' · '), local: left[key], remote: right[key] };
          if (resolution?.id === id && resolution.key === key && resolution.local === left[key] && resolution.remote === right[key]
              && ['local', 'remote'].includes(resolution.side)) value = conflict[resolution.side];
          else {
            plan.conflicts.push(conflict);
            // Keep the old comparison point until this field is resolved.
            if (base !== undefined) merged[key] = base;
            continue;
          }
        }
      }
      merged[key] = value;
      if (missing.has(key) || right[key] !== value) fields[name] = encode(key, value);
      if (!left || left[key] !== value) patch[key] = value;
    }
    if (!rawId) fields[ID] = id;
    const next = { ...old, ...patch, id };
    // 记录标识区分同岗位的独立轮次。无标识的手工行仍需防止误复制、自动合并和反复创建。
    if (!old && !rawId && names.has(nameKey(next))) {
      plan.issues.push(`${next.company} · ${next.position || '未填岗位'} 与已有记录重复，请核对飞书行。再次投递请从插件新增。`);
      duplicateNames.add(nameKey(next));
      continue;
    }
    names.add(nameKey(next));
    if (Object.keys(patch).length) {
      const [saved] = B.upsertBookmark(old ? [old] : [], next, now);
      // Normal editing preserves creation time. A deliberate Feishu date edit is explicit.
      locals.set(id, { ...saved, createdAt: next.createdAt ?? saved.createdAt });
      plan.pulled++;
    }
    if (Object.keys(fields).length) plan.update.push({ record_id: record.record_id, fields });
    pairs.set(id, { id, recordId: record.record_id, values: merged });
  }
  for (const [id, item] of locals) {
    if (remote.has(id)) continue;
    if (pairs.has(id)) { plan.detached++; continue; }
    if (B.bookmarkSyncDelay([item], now)) { plan.pending++; continue; }
    const values = project(item), fields = { [ID]: id };
    if (duplicateNames.has(nameKey(values))) continue;
    for (const [key, name] of columns) if (values[key]) fields[name] = encode(key, values[key]);
    plan.create.push({ fields });
    pairs.set(id, { id, values });
  }
  return { ...plan, local: [...locals.values()], pairs: [...pairs.values()] };
}

// 仅从已验证的个人连接构建原表地址，不接受页面传入的跳转目标或查询参数。
function personalTableUrl(config) {
  if (!config) return '';
  const target = F.parseTarget(config.url);
  if (target.base !== config.base || typeof config.table !== 'string' || !/^tbl[A-Za-z0-9_-]{6,100}$/.test(config.table)) {
    throw new Error('个人投递表地址无效，请重新连接。');
  }
  if (config.wiki !== undefined && (typeof config.wiki !== 'string' || !/^[A-Za-z0-9_-]{6,100}$/.test(config.wiki))) {
    throw new Error('个人知识库表格地址无效，请重新连接。');
  }
  const url = config.wiki ? new URL(target.url).origin + '/wiki/' + config.wiki : target.url;
  return url + '?table=' + config.table;
}

// 在本机解析分享文字，再把规范化后的单个链接交给后台。只接受飞书原表。
function parseTableLink(value, forSync = false) {
  if (typeof value !== 'string' || value.length > 8192) throw new Error('请只粘贴一条飞书表格链接。');
  if (/offerrich-feishu:/i.test(value)) {
    throw new Error('请复制自己的飞书多维表格链接，不能使用岗位共享邀请码。');
  }
  const schemes = value.match(/https?:\/\//gi) || [];
  const match = value.match(/https?:\/\/[^\s<>"'【】「」。，、；！？（）()[\]]+/i);
  if (schemes.length > 1) throw new Error('检测到多个链接，请只粘贴需要打开的那张表。');
  if (!match) throw new Error('没有找到表格链接。请在飞书表格右上角点「分享 → 复制链接」。');
  const link = embedUrl(match[0], true);
  return forSync ? link.split('?')[0] : link;
}

// 允许用户输入尚未验证的知识库节点。直接嵌入仍须明确选中数据表。
function embedUrl(value, allowWikiNode = false) {
  const invalid = '请粘贴飞书多维表格的原始链接，可从浏览器地址栏复制。';
  if (typeof value !== 'string' || value.length > 8192 || !/^https:\/\//i.test(value.trim())) throw new Error(invalid);
  let url;
  try { url = new URL(value); } catch { throw new Error(invalid); }
  if (url.username || url.password || url.port || !/^(?:[a-z0-9-]+\.)*feishu\.cn$/.test(url.hostname)) throw new Error(invalid);
  const match = url.pathname.match(/^\/(base|wiki)\/([A-Za-z0-9_-]{6,100})\/?$/);
  if (!match) throw new Error('请进入多维表格后复制地址栏中的链接。暂不支持分享短链和表单。');
  const base = url.origin + '/' + match[1] + '/' + match[2];
  const table = url.searchParams.get('table'), view = url.searchParams.get('view');
  if (!table && (match[1] === 'base' || allowWikiNode && table === null)) return base;
  // 从「求职总览」复制的地址指向仪表盘。同步仍按 Base 内专表名称定位，不能把组件当表。
  if (match[1] === 'base' && /^blk[A-Za-z0-9_-]{6,100}$/.test(table)) return base + '?table=' + table;
  if (!/^tbl[A-Za-z0-9_-]{6,100}$/.test(table)) throw new Error('请在飞书左侧选中数据表，复制浏览器地址栏中的完整链接。');
  return base + '?table=' + table + (/^vew[A-Za-z0-9_-]{6,100}$/.test(view) ? '&view=' + view : '');
}

function personalConfig(connect) {
  const appId = F.text(connect.appId, 120), secret = F.text(connect.secret, 512);
  if (!/^cli_[A-Za-z0-9_-]{6,100}$/.test(appId) || secret.length < 8 || secret === appId) throw new Error('请核对个人应用的 App ID 和 App Secret。');
  if (typeof connect.target !== 'string' || !/^https:\/\//i.test(connect.target.trim())) throw new Error('请填写个人多维表格链接，不接受共享配置。');
  const url = embedUrl(connect.target, true).split('?')[0];
  const wiki = new URL(url).pathname.match(/^\/wiki\/([A-Za-z0-9_-]+)$/)?.[1];
  if (wiki) return { url, wiki, base: '', table: '', appId, secret };
  return { ...F.parseTarget(url), appId, secret };
}

// 节点可能指向已共享的表，也可能在检查和确认之间发生变化。写入之前重新核对。
async function resolveWikiTarget(client, config, shared, checkedBase) {
  const base = await client.resolveWiki(config.wiki);
  if (checkedBase !== undefined && checkedBase !== base) {
    throw new Error('知识库指向的表格已变化，请重新检查连接。');
  }
  config.base = base;
  config.url = new URL(config.url).origin + '/base/' + base;
  assertSeparate(config, shared);
}

// 只把适合向用户展示的排查提示和步骤传回设置页，不转发飞书响应。
function checkFailure(error) {
  const fail = (step, text) => Object.assign(new Error(text), { code: 'CHECK_' + step });
  const code = error.feishuCode;
  if (code === 20069) return fail('PUBLISH', '飞书应用尚未启用，请在「版本管理与发布」确认应用已发布并启用。');
  if (code === 21001) return fail('POLICY', '飞书限制了当前账号或应用的访问。请联系飞书管理员或客服，提供错误码 21001，不要发送应用密钥。');
  if (code === 99991403) return fail('LIMIT', '飞书的本月接口额度已用完，请等额度恢复后再检查。');
  if (code === 99991400 || code === 1254306) return fail('LIMIT', '飞书暂时限制了请求，请稍后再检查或核对当前套餐。');
  if (code === 99991672) return fail('SCOPE', '飞书还没有允许这个应用使用多维表格。请开通「应用身份」权限，并发布新版本。');
  if (error.authFailed || [99991661, 99991663, 99991664, 99991665, 99991668].includes(code)) {
    return fail('APP', '飞书未能验证应用。请从同一个应用重新复制 App ID 和 App Secret。');
  }
  if ([1254004, 1254040, 1254041].includes(code)) return fail('BASE', '没有找到这张表。请核对个人表格链接，并确认已把应用加到表里。');
  if ([91403, 1254302, 1254304].includes(code)) {
    return fail('TABLE', '表格权限不足。请在这张个人表的「添加文档应用」里将应用设为「可管理」。如已设置，请检查表格的高级权限。');
  }
  if (code) return fail('OTHER', '飞书暂时无法完成检查，请稍后重试。' + (Number.isSafeInteger(code) ? '错误码 ' + code : ''));
  return error;
}

function createService({ vault, embedVault, sharedVault, get, set, remove, hasPermission, clientFactory, schedule, keepAlive }) {
  let active, queue = Promise.resolve();
  const serial = work => {
    const result = queue.then(work);
    queue = result.catch(() => {});
    return result;
  };
  const cancel = () => active?.abort();
  async function tableTarget() {
    const config = await vault.get();
    if (config) return { connected: true, url: personalTableUrl(config) };
    const saved = await embedVault.get();
    return { connected: false, url: saved ? embedUrl(saved.url) : '' };
  }
  async function state() {
    const target = await tableTarget();
    let status = (await get([STATUS]))[STATUS] || {};
    if (status.busy && !active) status = { failed: true, paused: true, message: '上次同步中断，请手动同步以重新核对两端记录。' };
    return { ...target, status };
  }
  async function run({ connect, automatic, resolution } = {}) {
    const old = await vault.get();
    if (automatic && !old) return;
    const last = (await get([STATUS]))[STATUS];
    if (automatic && last?.busy) {
      await set({ [STATUS]: { failed: true, paused: true, message: '上次同步中断，请手动同步以重新核对两端记录。' } });
      return;
    }
    if (automatic && last?.paused) return;
    if (!old && !connect) throw new Error('请先连接个人多维表格。');
    if (connect && old) throw new Error('已连接个人表，请先断开再更换。');
    if (connect?.template && !connect.checkedTable) throw new Error('请先检查求职模板，再确认连接。');
    const stop = keepAlive();
    active = new AbortController();
    const { signal } = active;
    const timeout = setTimeout(cancel, 95000);
    let settingUp = Boolean(connect);
    const check = () => { if (signal.aborted) throw new Error('同步已中止，下次将重新核对记录。'); };
    try {
      if (!await hasPermission()) throw new Error('需要飞书接口访问权限，请手动授权后同步。');
      let config = old;
      if (connect) config = personalConfig(connect);
      if (connect && config.wiki && !connect.checkedBase) throw new Error('请先检查知识库表格，再确认连接。');
      const shared = await sharedVault.get();
      assertSeparate(config, shared);
      await set({ [STATUS]: { busy: true, message: connect ? '正在连接并检查个人投递表…' : '正在核对两端记录…' } });
      const client = clientFactory(config, { signal, schema });
      if (connect) {
        if (config.wiki) await resolveWikiTarget(client, config, shared, connect.checkedBase);
        check();
        await client.setup(connect.checkedTable, connect.template ? scheduleName : undefined);
        check();
        assertSeparate(config, await sharedVault.get());
        await vault.save(config);
        settingUp = false;
        await embedVault.clear();
      } else await client.validateTable();
      if (!automatic) await schedule(true);
      const records = await client.records();
      const saved = await get([B.STORAGE_KEY, BASELINE]);
      const local = saved[B.STORAGE_KEY] === undefined ? [] : saved[B.STORAGE_KEY];
      if (!Array.isArray(local)) throw new Error('本地投递记录格式异常，已停止同步。');
      const baseline = saved[BASELINE];
      const previous = baseline?.table === config.table && baseline?.base === config.base ? baseline.pairs : [];
      const plan = planSync(local, records, previous, resolution);
      if (records.length + plan.create.length > 3000) throw new Error('个人投递表超过单次同步上限（3,000 行）。');
      check();
      // Re-read before overwriting cells. A concurrent remote edit must be
      // compared with the same baseline, not lost during a long paginated read.
      if (plan.update.length) {
        const latest = new Map((await client.records()).map(row => [row.record_id, row.fields]));
        const original = new Map(records.map(row => [row.record_id, row.fields]));
        for (const { record_id } of plan.update) {
          const current = latest.get(record_id);
          if (!current || schema.fields.some(({ field_name }) =>
            JSON.stringify(current[field_name]) !== JSON.stringify(original.get(record_id)[field_name]))) {
            throw new Error('刚刚有人修改了飞书记录，请立即同步或等待下次自动检查。');
          }
        }
      }
      check();
      const created = await client.apply({ create: plan.create, update: plan.update, remove: [] });
      const ids = new Map(created.map(record => [F.cell(record.fields?.[ID]), record.record_id]));
      for (const pair of plan.pairs) if (validRecord(ids.get(pair.id))) pair.recordId = ids.get(pair.id);
      const values = { [BASELINE]: { base: config.base, table: config.table, pairs: plan.pairs } };
      if (plan.pulled) {
        // Never replace a newer board (including a notes-only edit) with a snapshot taken before a network round trip.
        const latest = (await get([B.STORAGE_KEY]))[B.STORAGE_KEY];
        if (JSON.stringify(latest) !== JSON.stringify(saved[B.STORAGE_KEY])) throw new Error('同步时本地记录已变化，将重新核对。');
        values[B.STORAGE_KEY] = plan.local;
      }
      check();
      const count = plan.create.length + plan.update.length;
      const message = [`飞书写入 ${count} 条，本地更新 ${plan.pulled} 条。`,
        plan.pending ? `${plan.pending} 条新增投递将在撤销期后同步。` : '',
        plan.conflicts.length ? `${plan.conflicts.length} 处冲突待选择。` : '',
        plan.issues.length ? `${plan.issues.length} 条需检查。` : '',
        plan.detached ? `${plan.detached} 条仅在一端保留。` : ''].join('');
      await set({ ...values, [STATUS]: { message, at: Date.now(), conflicts: plan.conflicts, issues: plan.issues } });
    } catch (error) {
      const paused = ['FEISHU_POLICY', 'FEISHU_QUOTA', 'FEISHU_API'].includes(error.code) || signal.aborted;
      const reason = settingUp && error.feishuCode ? checkFailure(error) : error;
      await set({ [STATUS]: { failed: true, paused, message: reason.message || '同步失败，请重新核对。' } });
      throw reason;
    } finally {
      clearTimeout(timeout); active = null; stop();
    }
    return state();
  }
  return {
    state, cancel, tableTarget,
    inspect(input) {
      return serial(async () => {
        if (await vault.get()) throw new Error('已经连接，请刷新后查看同步状态。');
        const config = personalConfig(input);
        const shared = await sharedVault.get();
        assertSeparate(config, shared);
        if (!await hasPermission()) throw new Error('请允许插件访问飞书接口，再点「检查连接」。');
        const stop = keepAlive();
        active = new AbortController();
        const signal = active.signal;
        const timeout = setTimeout(cancel, 45000);
        try {
          const client = clientFactory(config, { signal, schema });
          if (config.wiki) await resolveWikiTarget(client, config, shared);
          const result = await client.inspectPersonal(input.template ? scheduleName : undefined);
          const saved = await get([B.STORAGE_KEY]);
          if (signal.aborted) throw new Error('检查已中止。');
          const stored = saved[B.STORAGE_KEY] === undefined ? [] : saved[B.STORAGE_KEY];
          if (!Array.isArray(stored) || stored.length > 3000) throw new Error('请检查本机投递记录，单次最多同步 3,000 条。');
          return { name: result.name, exists: result.exists, count: stored.length, sharing: Boolean(shared),
            ...(result.table ? { checkedTable: result.table } : {}),
            ...(config.wiki ? { checkedBase: config.base } : {}) };
        } catch (error) {
          if (signal.aborted) throw new Error('检查连接超时或被取消，未开始同步。请重新检查。');
          throw checkFailure(error);
        } finally { clearTimeout(timeout); active = null; stop(); }
      });
    },
    setEmbed(target) {
      return serial(async () => {
        if (await vault.get()) throw new Error('已开启双向同步，请先断开再更换原表。');
        if (target === '') await embedVault.clear();
        else await embedVault.save({ url: embedUrl(target) });
        return state();
      });
    },
    sync: options => serial(() => run(options)),
    disconnect() {
      cancel();
      return serial(async () => {
        await vault.clear();
        await schedule(false);
        await remove([BASELINE, STATUS]);
        return state();
      });
    }
  };
}

const createChecks = F.createChecks;

function register(deps, handlers) {
  const schedule = async enabled => {
    if (!enabled) await chrome.alarms.clear(ALARM);
    else if (!await chrome.alarms.get(ALARM)) await chrome.alarms.create(ALARM, { periodInMinutes: 5 });
  };
  const service = createService({ ...deps, schedule });
  const checks = createChecks(service);
  for (const [key, action] of Object.entries({
    STATE: service.state, EMBED: payload => service.setEmbed(payload.target),
    CHECK: checks.start, CHECK_STATUS: checks.status,
    CONNECT: payload => service.sync({ connect: payload }),
    SYNC: payload => service.sync({ resolution: payload.resolution }), DISCONNECT: service.disconnect
  })) {
    handlers['OFFER_PERSONAL_' + key] = (payload, sender) => {
      if (sender.id !== chrome.runtime.id || sender.url?.split(/[?#]/)[0] !== chrome.runtime.getURL('feishu-personal.html')) throw new Error('请在插件的个人飞书同步页操作。');
      return action(payload, sender);
    };
  }
  // 投递页只能打开已保存的原表，或请求一次遵守暂停状态的自动核对。
  // 只返回规范化的原表地址。凭据、冲突和手动覆盖仍交给本地同步页处理。
  const boardOnly = action => (_payload, sender) => {
    if (sender.id !== chrome.runtime.id || sender.url?.split(/[?#]/)[0] !== chrome.runtime.getURL('index.html')
      || (sender.frameId != null && sender.frameId !== 0)) {
      throw new Error('请在插件的投递记录页操作。');
    }
    return action();
  };
  handlers.OFFER_PERSONAL_OPEN_TABLE = boardOnly(service.tableTarget);
  handlers.OFFER_PERSONAL_BOARD_RETURN = boardOnly(async () => {
    const result = await service.sync({ automatic: true });
    return { refreshed: Boolean(result) };
  });
  let timer;
  const automatic = () => { void service.sync({ automatic: true }).catch(() => {}); };
  const restore = () => {
    void deps.vault.get().then(async config => {
      if (config) { await schedule(true); automatic(); }
    }).catch(() => {});
  };
  chrome.runtime.onInstalled.addListener(restore);
  chrome.runtime.onStartup.addListener(restore);
  chrome.alarms.onAlarm.addListener(alarm => { if (alarm.name === ALARM) automatic(); });
  chrome.storage.onChanged.addListener((changes, area) => {
    const change = changes[B.STORAGE_KEY];
    if (area !== 'local' || !change || changes[BASELINE]) return;
    // Note/flow edits do not affect any synced field.
    if (Array.isArray(change.oldValue) && Array.isArray(change.newValue) && change.oldValue.length === change.newValue.length
      && change.newValue.every((row, i) => row.id === change.oldValue[i].id
        && columns.every(([key]) => row[key] === change.oldValue[i][key]))) return;
    clearTimeout(timer); timer = setTimeout(automatic, Math.max(1800, B.bookmarkSyncDelay(change.newValue)));
  });
  chrome.permissions.onRemoved.addListener(({ origins }) => {
    if (origins?.some(origin => [F.PERMISSION, 'https://*/*', '<all_urls>'].includes(origin))) service.cancel();
  });
}
globalThis.OfferPersonalFeishu = { ALARM, STATUS, BASELINE, schema, columns, project, planSync, assertSeparate, parseTableLink, createService, createChecks, register };
})();
