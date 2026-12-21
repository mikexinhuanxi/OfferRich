(() => {
const originOf = value => {
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.username || url.password) throw new Error('请使用不含账号信息的 HTTPS 网站地址。');
  return url.origin;
};
const permissionFor = value => `https://${new URL(originOf(value)).hostname}/*`;
const encoder = new TextEncoder();
async function seal(key, origin, value) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: encoder.encode(origin) }, key, encoder.encode(JSON.stringify(value)));
  return { iv, data };
}
async function unseal(key, origin, record) {
  const data = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: record.iv, additionalData: encoder.encode(origin) }, key, record.data);
  return JSON.parse(new TextDecoder().decode(data));
}
function localDatabase() {
  const database = new Promise((resolve, reject) => {
    const request = indexedDB.open('offerrich-login-vault', 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('key');
      request.result.createObjectStore('accounts', { keyPath: 'origin' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(new Error('本地账号存储无法打开，请重试。'));
  });
  return async (store, operation, ...args) => {
    const db = await database;
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(store, ['get', 'getAll'].includes(operation) ? 'readonly' : 'readwrite');
      const request = transaction.objectStore(store)[operation](...args);
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = transaction.onerror = () => reject(new Error('本地账号存储失败，请重试。'));
    });
  };
}
function createVault(database = localDatabase()) {
  let queue = Promise.resolve();
  const serial = work => { const result = queue.then(work); queue = result.catch(() => {}); return result; };
  async function key() {
    let value = await database('key', 'get', 'aes');
    if (!value) {
      value = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
      await database('key', 'put', value, 'aes');
    }
    return value;
  }
  async function read(origin) {
    const record = await database('accounts', 'get', origin);
    return record ? { ...await unseal(await key(), origin, record), origin, autoFill: record.autoFill } : null;
  }
  return {
    list: () => serial(async () => {
      const records = await database('accounts', 'getAll');
      return Promise.all(records.map(async record => {
        const { username } = await unseal(await key(), record.origin, record);
        return { origin: record.origin, username, autoFill: record.autoFill };
      }));
    }),
    get: value => serial(() => read(originOf(value))),
    save: value => serial(async () => {
      const origin = originOf(value.origin);
      const username = String(value.username || '').trim();
      if (!username || username.length > 320) throw new Error('请填写有效的账号（最多320个字符）。');
      const password = value.password || (await read(origin))?.password;
      if (typeof password !== 'string' || !password || password.length > 4096) throw new Error('请填写密码（最多4096个字符）。');
      await database('accounts', 'put', { origin, autoFill: value.autoFill === true, ...await seal(await key(), origin, { username, password }) });
      return { saved: true };
    }),
    remove: value => serial(async () => { await database('accounts', 'delete', originOf(value)); return { removed: true }; })
  };
}
globalThis.OfferLoginVault = { originOf, permissionFor, seal, unseal, createVault };
})();
