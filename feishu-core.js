(() => {
'use strict';
const API = 'https://open.feishu.cn/open-apis';
const PERMISSION = 'https://open.feishu.cn/*';
const TABLE_NAME = 'OfferRich 好友共享 v1';
const MARKER = 'offerrich-v1';
const FIELDS = ['格式', '成员标识', '记录标识', '成员', '公司', '更新时间'];
const LEGACY_FIELDS = ['岗位', '阶段', '记录状态'];
const STAGES = ['collected', 'submitted', 'screening', 'assessment', 'interview', 'offer'];
const text = (v, max = 100) => typeof v === 'string' ? v.trim().slice(0, max) : '';
const identifier = (v, prefix = '') => typeof v === 'string' && new RegExp(`^${prefix}[A-Za-z0-9_-]{6,100}$`).test(v);
function decodeInvitation(input) {
  let data;
  try { data = JSON.parse(decodeURIComponent(input.slice('offerrich-feishu:'.length))); } catch { throw new Error('邀请码不完整，请重新复制。'); }
  if (!data || typeof data !== 'object' || Array.isArray(data) || ![1, 2].includes(data.v) || !identifier(data.base) || !identifier(data.table, 'tbl')) throw new Error('邀请码版本或表格标识无效。');
  if (data.appId !== undefined && (typeof data.appId !== 'string' || !/^cli_[A-Za-z0-9_-]{6,100}$/.test(data.appId))) throw new Error('邀请码中的 App ID 无效。');
  if (data.v === 2 && (!data.appId || typeof data.secret !== 'string' || data.secret.trim().length < 8 || data.secret.length > 512)) throw new Error('含密钥的连接配置不完整，请发起人重新复制。');
  if (typeof data.url !== 'string' || data.url.startsWith('offerrich-feishu:')) throw new Error('邀请码中的表格地址无效。');
  return data;
}
function parseTarget(value) {
  if (typeof value !== 'string' || value.length > 8192) throw new Error('连接配置无效或过长，请重新复制。');
  const input = value.trim();
  if (input.startsWith('offerrich-feishu:')) {
    const data = decodeInvitation(input);
    const location = parseTarget(data.url);
    if (location.base !== data.base) throw new Error('邀请码中的表格地址不一致。');
    return { ...location, table: data.table, ...(data.appId ? { appId: data.appId } : {}) };
  }
  let url;
  try { url = new URL(input); } catch { throw new Error('请粘贴完整的飞书多维表格链接，或好友提供的 OfferRich 邀请码。'); }
  if (url.protocol !== 'https:' || url.username || url.password || url.port || !/^(?:[a-z0-9-]+\.)*feishu\.cn$/i.test(url.hostname)) throw new Error('仅支持 feishu.cn 的 HTTPS 多维表格地址。');
  const base = url.pathname.match(/^\/base\/([A-Za-z0-9_-]+)\/?$/)?.[1];
  if (!identifier(base)) throw new Error('请打开原始多维表格，复制含 /base/ 的地址；暂不支持知识库、表单或分享短链。');
  // A pasted URL selects a Base. Never adopt or write into an unrelated user table.
  return { base, table: '', url: url.origin + '/base/' + base };
}
// Secrets are imported explicitly by the trusted page, never by location parsing.
function parseConnection(value) {
  const target = parseTarget(value);
  if (!value.trim().startsWith('offerrich-feishu:')) return target;
  const data = decodeInvitation(value.trim());
  return { ...target, ...(data.v === 2 ? { secret: data.secret.trim() } : {}) };
}
function invitation(config) {
  if (!identifier(config.base) || !identifier(config.table, 'tbl')) throw new Error('请先完成连接。');
  return 'offerrich-feishu:' + encodeURIComponent(JSON.stringify({ v: 1, base: config.base, table: config.table, url: config.url,
    ...(/^cli_[A-Za-z0-9_-]{6,100}$/.test(config.appId) ? { appId: config.appId } : {}) }));
}
function legacyConnectionInvitation(config) {
  const location = parseTarget(invitation(config));
  const { appId, secret } = credentials(config);
  return 'offerrich-feishu:' + encodeURIComponent(JSON.stringify({ v: 2, ...location, appId, secret }));
}
// v3 hides credentials in copied text. The shared format key is bundled with
// the extension so recipients need no password; it is NOT an access boundary.
const ENCRYPTED_PREFIX = 'offerrich-feishu-encrypted:';
const inviteEncoder = new TextEncoder();
const inviteAAD = inviteEncoder.encode('OfferRich Feishu invitation v3');
function isEncryptedInvitation(value) { return typeof value === 'string' && value.trim().startsWith(ENCRYPTED_PREFIX); }
const toBase64 = bytes => btoa(String.fromCharCode(...bytes));
function fromBase64(value, length) {
  if (typeof value !== 'string' || value.length > 12000 || !/^[A-Za-z0-9+/]+={0,2}$/.test(value)) throw new Error('invalid');
  const bytes = Uint8Array.from(atob(value), c => c.charCodeAt(0));
  if (toBase64(bytes) !== value || (length && bytes.length !== length)) throw new Error('invalid');
  return bytes;
}
async function invitationKey(usage) {
  // Public format material, deliberately reproducible by every installed copy.
  const bytes = await crypto.subtle.digest('SHA-256', inviteEncoder.encode('OfferRich shared invitation format key v3'));
  return crypto.subtle.importKey('raw', bytes, 'AES-GCM', false, [usage]);
}
async function connectionInvitation(config) {
  const plaintext = legacyConnectionInvitation(config);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await invitationKey('encrypt');
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: inviteAAD, tagLength: 128 }, key, inviteEncoder.encode(plaintext));
  return ENCRYPTED_PREFIX + JSON.stringify({ v: 3, iv: toBase64(iv), data: toBase64(new Uint8Array(data)) });
}
async function decryptInvitation(value) {
  let iv, data;
  try {
    if (!isEncryptedInvitation(value) || value.length > 16384) throw new Error('invalid');
    const envelope = JSON.parse(value.trim().slice(ENCRYPTED_PREFIX.length));
    if (envelope.v !== 3 || Object.keys(envelope).sort().join(',') !== 'data,iv,v') throw new Error('invalid');
    iv = fromBase64(envelope.iv, 12); data = fromBase64(envelope.data);
    if (data.length < 17 || data.length > 8192) throw new Error('invalid');
  } catch { throw new Error('加密配置格式无效或版本不支持，请发起人重新复制。'); }
  try {
    const key = await invitationKey('decrypt');
    const plaintext = await crypto.subtle.decrypt({ name: 'AES-GCM', iv, additionalData: inviteAAD, tagLength: 128 }, key, data);
    const target = parseConnection(new TextDecoder('utf-8', { fatal: true }).decode(plaintext));
    if (!target.secret) throw new Error('invalid');
    return target;
  } catch { throw new Error('解密失败：配置已损坏，请发起人重新复制。'); }
}
function credentials(raw) {
  const appId = text(raw.appId, 120), secret = text(raw.secret, 512), name = text(raw.name, 32);
  if (!/^cli_[A-Za-z0-9_-]{6,100}$/.test(appId)) throw new Error('App ID 应以 cli_ 开头，请从飞书应用的「凭证与基础信息」复制。');
  if (!secret || secret.length < 8) throw new Error('请填写共用应用的 App Secret；好友向发起人单独获取，已保存时可留空保留。');
  if (!name) throw new Error('请填写一个好友能辨认的昵称。');
  return { appId, secret, name };
}
function cell(value) {
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) return value.map(item => typeof item === 'string' ? item : typeof item?.text === 'string' ? item.text : '').join('');
  return '';
}
function localStage(bookmark) {
  const legacy = { submitted: 'submitted', screening: 'screening', interview: 'interview', offer: 'offer', rejected: 'submitted' };
  return bookmark.stage || legacy[bookmark.status];
}
function projection(bookmark, config) {
  if (!bookmark || !text(bookmark.company) || !text(bookmark.id, 160)) return null;
  const stage = localStage(bookmark);
  if (!STAGES.includes(stage)) return null;
  return { '格式': MARKER, '成员标识': config.owner, '记录标识': text(bookmark.id, 160), '成员': config.name,
    '公司': text(bookmark.company),
    '更新时间': String(Number.isFinite(bookmark.updatedAt) ? bookmark.updatedAt : 0) };
}
function remoteRow(record) {
  const f = record?.fields || {};
  if (cell(f['格式']) !== MARKER || !text(cell(f['成员标识']), 160) || !text(cell(f['记录标识']), 160)) return null;
  return { remoteId: text(record.record_id, 160), owner: text(cell(f['成员标识']), 160), id: text(cell(f['记录标识']), 160),
    name: text(cell(f['成员']), 32), company: text(cell(f['公司'])), updatedAt: Number(cell(f['更新时间'])) || 0 };
}
function planSync(bookmarks, records, config) {
  const wanted = new Map();
  for (const bookmark of bookmarks) { const fields = projection(bookmark, config); if (fields && (config.shareCollected || localStage(bookmark) !== 'collected')) wanted.set(fields['记录标识'], fields); }
  const own = new Map(), remove = [], create = [], update = [];
  for (const record of records) {
    const row = remoteRow(record);
    if (!row || row.owner !== config.owner || !/^rec[A-Za-z0-9_-]+$/.test(row.remoteId)) continue;
    if (own.has(row.id)) remove.push(row.remoteId); else own.set(row.id, record);
  }
  for (const [id, fields] of wanted) {
    const old = own.get(id);
    if (!old) create.push({ fields });
    else {
      // Clear only legacy columns already present on this member's record.
      // Do not recreate removed columns or touch friends' records.
      const clear = Object.fromEntries(LEGACY_FIELDS.filter(key => cell(old.fields[key])).map(key => [key, '']));
      if (FIELDS.some(key => cell(old.fields[key]) !== fields[key]) || Object.keys(clear).length) update.push({ record_id: old.record_id, fields: { ...fields, ...clear } });
    }
  }
  for (const [id, record] of own) if (!wanted.has(id)) remove.push(record.record_id);
  return { create, update, remove, total: wanted.size };
}
const companyKey = value => text(value).normalize('NFKC').toLowerCase().replace(/[\s·•,，。]/g, '');
function compare(local, remote, friend, { includeCollected = false } = {}) {
  const key = row => companyKey(row.company);
  const mine = new Map(), theirs = new Map();
  for (const row of local.filter(row => row.company && STAGES.includes(localStage(row)) && (includeCollected || localStage(row) !== 'collected'))) {
    const k = key(row); if (!mine.has(k)) mine.set(k, { company: row.company });
  }
  for (const row of remote.filter(row => row.owner === friend && row.company)) {
    const k = key(row); if (!theirs.has(k)) theirs.set(k, { company: row.company });
  }
  return [...new Set([...mine.keys(), ...theirs.keys()])].map(k => ({ ...(theirs.get(k) || mine.get(k)),
    kind: mine.has(k) ? theirs.has(k) ? 'both' : 'mine' : 'friend', mine: mine.get(k), friend: theirs.get(k) }))
    .sort((a, b) => a.company.localeCompare(b.company, 'zh-Hans-CN'));
}
function apiError(code, status) {
  if (code === 21001) return '飞书访问控制策略拒绝了当前账号/应用，请联系账号管理员或飞书支持核对账号资格与应用访问策略。获取令牌阶段被拒绝时，修改表格授权或重复导入权限不能解决；确认平台允许此账号/应用访问后再手动重试。';
  if (code === 99991403) return '飞书当月 API 额度已用尽，已停止自动请求；请查看飞书管理后台权益，额度恢复后手动重试。';
  if (status === 429 || code === 99991400) return '飞书请求过于频繁，请稍后手动重试。';
  if (code === 99991672) return '应用缺少此接口的权限范围。请在当前 App ID 对应应用中开通多维表格权限 bitable:app，并确认已发布生效。表格文档应用授权不能代替接口权限。';
  if ([99991661, 99991663, 99991664, 99991665, 99991668, 99991671, 99991677].includes(code) || status === 401) return '飞书访问令牌无效或已过期，请核对 App ID / Secret 后重新连接。请勿发送 Secret。';
  if (code === 91403) return '当前应用被目标表格拒绝。请核对下方 App ID 和 /base/ 地址；共用应用模式下，请发起人在「… → 更多 → 添加文档应用」确认同一个应用已加入此表并获正确权限。好友无需另外创建或添加应用；也无需为此提高好友本人的表格权限。';
  if (code === 1254302) return '当前应用没有所需的数据表访问权限。若表格启用了高级权限，请由所有者检查应用所在角色的数据表、字段和记录读写范围；仅添加文档应用可能不足。不要关闭高级权限或扩大其他成员权限。';
  if (code === 1254304) return '飞书拒绝了当前行或列的高级权限操作，请由表格所有者核对角色授权和当前版本支持范围。';
  if (code === 1254306) return '飞书返回表格套餐权益限制，请由表格所有者核对行数和功能权益；修改应用权限不能解决此错误。';
  if (status === 403) return '飞书拒绝访问此接口。请根据失败步骤和错误码核对当前应用及表格授权；不要重复导入全部权限。';
  if ([1254004, 1254040, 1254041].includes(code) || status === 404) return '找不到表格，或当前应用没有访问权限。请核对链接，并请发起人确认共用应用已添加到这张表。';
  return `飞书操作失败（${Number.isFinite(code) ? code : status || '网络响应异常'}）。请按配置指引核对权限、应用发布状态和表格授权后重试。`;
}
function createClient(config, { fetcher = globalThis.fetch, signal } = {}) {
  let token = '', tokenUntil = 0;
  function failureDetails(path, method, value, status) {
    const endpoint = path.split('?')[0];
    const step = endpoint.endsWith('/tenant_access_token/internal') ? '获取应用令牌'
      : endpoint.endsWith('/fields') ? '检查共享字段'
      : endpoint.endsWith('/batch_create') ? '新增共享记录'
      : endpoint.endsWith('/batch_update') ? '更新共享记录'
      : endpoint.endsWith('/batch_delete') ? '撤回共享记录'
      : endpoint.endsWith('/records') ? '读取共享记录'
      : endpoint.endsWith('/tables') ? method === 'POST' ? '创建专用共享表' : '读取数据表列表' : '请求飞书接口';
    const details = [step, `飞书错误码 ${Number.isFinite(value.code) ? value.code : '未提供'}`, `HTTP ${status}`];
    if (/^cli_[A-Za-z0-9_-]{1,100}$/.test(config.appId)) details.push(`App ID ${config.appId}`);
    const logId = value.error?.log_id;
    if (typeof logId === 'string' && /^[A-Za-z0-9_-]{8,100}$/.test(logId)) details.push(`请求 ID ${logId}`);
    const advice = value.code === 1254302 && endpoint.endsWith('/tables') && method === 'POST'
      ? '创建数据表需要当前应用对这张多维表格具有「可管理」权限，只有「可编辑」会被拒绝。请由表格所有者在「… → 更多 → 添加文档应用」中将自己的应用设为「可管理」，或使用好友已经初始化完成的共享表邀请码。可管理还允许管理文档协作者，请仅对专用共享表授予。无需重复导入已开通的接口权限。'
      : apiError(value.code, status);
    return `【${details.join('；')}】${advice}`;
  }
  async function fetchJson(path, { method = 'GET', body, auth = true } = {}) {
    if (signal?.aborted) throw new Error('操作已取消。');
    if (auth && (!token || Date.now() >= tokenUntil)) {
      const data = await fetchJson('/auth/v3/tenant_access_token/internal', { method: 'POST', auth: false,
        body: { app_id: config.appId, app_secret: config.secret } });
      if (typeof data.tenant_access_token !== 'string' || !data.tenant_access_token) throw new Error('飞书没有返回有效访问凭证，请检查应用配置。');
      token = data.tenant_access_token; tokenUntil = Date.now() + Math.max(0, (Number(data.expire) || 0) - 60) * 1000;
    }
    const controller = new AbortController();
    const cancel = () => controller.abort();
    signal?.addEventListener('abort', cancel, { once: true });
    const timer = setTimeout(cancel, 12000);
    try {
      const response = await fetcher(API + path, { method, headers: { 'Content-Type': 'application/json', ...(auth ? { Authorization: `Bearer ${token}` } : {}) },
        ...(body ? { body: JSON.stringify(body) } : {}), signal: controller.signal, credentials: 'omit', redirect: 'error', cache: 'no-store' });
      let value;
      try { value = await response.json(); } catch { throw new Error('飞书响应无法读取，请稍后重试。'); }
      if (!response.ok || value.code !== 0) {
        if ([99991661, 99991663, 99991664, 99991665, 99991668, 99991671, 99991677].includes(value.code)) token = '';
        const error = new Error(failureDetails(path, method, value, response.status));
        error.code = value.code === 21001 ? 'FEISHU_POLICY' : value.code === 99991403 ? 'FEISHU_QUOTA' : 'FEISHU_API'; throw error;
      }
      return auth ? value.data || {} : value;
    } catch (error) {
      if (signal?.aborted) throw new Error('操作已取消，已完成的飞书操作会在下次同步时核对。');
      if (controller.signal.aborted) throw new Error('连接飞书超时，已有清单已保留，请检查网络后重试。');
      if (error instanceof TypeError) throw new Error('无法连接飞书，请检查网络及扩展的网站授权后重试。');
      throw error;
    } finally { clearTimeout(timer); signal?.removeEventListener('abort', cancel); }
  }
  async function all(path) {
    const items = [], seen = new Set(); let page = '';
    for (let i = 0; i < 30; i++) {
      const data = await fetchJson(path + (path.includes('?') ? '&' : '?') + 'page_size=100' + (page ? '&page_token=' + encodeURIComponent(page) : ''));
      // Feishu may omit items for a new, empty records table. Accept only an
      // explicit zero total on the first and final page, never an unknown list.
      const emptyRecords = path.endsWith('/records') && i === 0 && data.items == null && data.total === 0 && data.has_more === false;
      if (!Array.isArray(data.items) && !emptyRecords) {
        const step = path.endsWith('/records') ? '读取共享记录' : path.endsWith('/fields') ? '检查共享字段' : '读取数据表列表';
        const shape = data.items == null ? '缺失或null' : typeof data.items;
        throw new Error(`飞书返回的列表不完整（${step}；items=${shape}；has_more=${typeof data.has_more === 'boolean' ? data.has_more : '未提供或异常'}；total=${Number.isSafeInteger(data.total) ? data.total : '未提供或异常'}；页=${i + 1}），已停止操作以保护共享记录。`);
      }
      items.push(...(data.items || []));
      if (!data.has_more) return items;
      if (!data.page_token || seen.has(data.page_token)) throw new Error('飞书分页异常，已停止操作以保护共享记录。');
      page = data.page_token; seen.add(page);
    }
    throw new Error('共享表格超过本版单次处理上限（3,000条），请拆分好友小组。');
  }
  const basePath = () => `/bitable/v1/apps/${encodeURIComponent(config.base)}/tables`;
  const tablePath = () => `${basePath()}/${encodeURIComponent(config.table)}`;
  async function validateTable() {
    const fields = await all(tablePath() + '/fields');
    if (!FIELDS.every(key => fields.some(f => f.field_name === key && f.type === 1))) throw new Error('共享表字段不匹配。请使用 OfferRich 自动建立的专用表，不要改名或更改字段类型。');
  }
  return {
    async setup() {
      if (!config.table) {
        const tables = await all(basePath());
        const matches = tables.filter(table => table.name === TABLE_NAME);
        if (matches.length > 1) throw new Error('发现多个同名共享表，请让好友从已连接的插件复制邀请码。');
        if (matches.length === 1) config.table = matches[0].table_id;
        else {
          const data = await fetchJson(basePath(), { method: 'POST', body: { table: { name: TABLE_NAME, default_view_name: '所有成员',
            fields: FIELDS.map(field_name => ({ field_name, type: 1 })) } } });
          config.table = data.table_id;
        }
      }
      if (!identifier(config.table, 'tbl')) throw new Error('飞书没有返回有效共享表标识，请重试连接。');
      await validateTable(); return { table: config.table };
    },
    validateTable,
    records: () => all(tablePath() + '/records'),
    async apply(plan) {
      // Mutations are not blindly retried: after uncertain failure the next run re-reads remote IDs.
      for (const [action, list, key] of [['batch_create', plan.create, 'records'], ['batch_update', plan.update, 'records'], ['batch_delete', plan.remove, 'records']]) {
        for (let i = 0; i < list.length; i += 100) {
          const batch = list.slice(i, i + 100);
          const data = await fetchJson(`${tablePath()}/records/${action}`, { method: 'POST', body: { [key]: batch } });
          if (action !== 'batch_delete' && (!Array.isArray(data.records) || data.records.length !== batch.length)) throw new Error('飞书未确认全部记录写入，请重新同步核对，已有数据不会清空。');
          if (action === 'batch_delete' && (!Array.isArray(data.records) || data.records.length !== batch.length || data.records.some(r => r.deleted !== true))) throw new Error('部分共享记录未确认删除，请重新同步核对。');
        }
      }
    }
  };
}
globalThis.OfferFeishu = Object.freeze({ API, PERMISSION, TABLE_NAME, MARKER, FIELDS, STAGES, text, parseTarget, parseConnection, invitation, connectionInvitation, isEncryptedInvitation, decryptInvitation, credentials, cell,
  projection, remoteRow, planSync, compare, companyKey, apiError, createClient });
})();
