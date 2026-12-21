(() => {
'use strict';
function createVault(database, name = 'offerrich-feishu-vault') {
  let opened;
  if (!database) database = async (operation, ...args) => {
    opened ||= new Promise((resolve, reject) => {
      const request = indexedDB.open(name, 1);
      request.onupgradeneeded = () => request.result.createObjectStore('values');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(new Error('飞书本地配置库无法打开。'));
    });
    const db = await opened;
    return new Promise((resolve, reject) => {
      const tx = db.transaction('values', operation === 'get' ? 'readonly' : 'readwrite');
      const request = tx.objectStore('values')[operation](...args);
      tx.oncomplete = () => resolve(request.result);
      tx.onerror = tx.onabort = () => reject(new Error('飞书本地配置保存失败，请重试。'));
    });
  };
  let queue = Promise.resolve();
  const serial = work => { const result = queue.then(work); queue = result.catch(() => {}); return result; };
  const encoded = value => new TextEncoder().encode(value);
  async function key() {
    let value = await database('get', 'aes');
    if (!value) { value = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']); await database('put', value, 'aes'); }
    return value;
  }
  return {
    get: () => serial(async () => {
      const record = await database('get', 'config');
      if (!record) return null;
      const data = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: record.iv, additionalData: encoded('offerrich-feishu-v1') }, await key(), record.data);
      return JSON.parse(new TextDecoder().decode(data));
    }),
    save: value => serial(async () => {
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: encoded('offerrich-feishu-v1') }, await key(), encoded(JSON.stringify(value)));
      await database('put', { iv, data }, 'config');
    }),
    clear: () => serial(() => database('delete', 'config'))
  };
}
globalThis.OfferFeishuVault = { createVault };
})();
