(() => {
'use strict';
const channelLost = error => ['CONNECTION_FAILED', 'INVALID_RESPONSE', 'TIMEOUT'].includes(error?.code)
  || /message (?:port|channel) closed|receiving end does not exist|context invalidated|disconnected port/i.test(error?.message || '');
const reloadHelp = '暂时联系不上插件后台。请在浏览器的「管理扩展」里重新加载 OfferRich，关闭旧页面，再从「投递记录」进入。无需重建飞书应用。';

async function requestApiAccess() {
  const access = { origins: [globalThis.OfferFeishu.PERMISSION] };
  try { return await chrome.permissions.request(access); }
  catch (error) {
    // 授权弹窗的回调也可能断开。只读核对实际授权，不再弹一次窗口。
    if (!channelLost(error)) throw error;
    return chrome.permissions.contains(access);
  }
}

async function inspectConnection(request, payload) {
  const operationId = crypto.randomUUID();
  const deadline = Date.now() + 60000;
  try {
    const receipt = await request('CHECK', { ...payload, operationId }, 5000);
    if (!receipt?.accepted || receipt.operationId !== operationId) throw new Error(reloadHelp);
  } catch (error) {
    if (!channelLost(error)) throw error;
    // 即使收不到回执，后台也可能已经开始。只查原任务，绝不重发凭证。
  }
  let failures = 0;
  while (Date.now() < deadline) {
    let task;
    try {
      task = await request('CHECK_STATUS', { operationId }, 5000);
      failures = 0;
    } catch (error) {
      if (!channelLost(error)) throw error;
      if (++failures >= 3) throw new Error(reloadHelp);
    }
    if (task) {
      if (task.operationId !== operationId || task.phase === 'missing') {
        throw new Error('未找到这次检查的结果，没有提交这次设置。已保留填写内容，请再点一次「检查连接」。');
      }
      if (task.phase === 'done' && task.result) return task.result;
      if (task.phase === 'failed') throw Object.assign(new Error(task.error.message), { code: task.error.code });
      if (task.phase !== 'running') throw new Error(reloadHelp);
    }
    await new Promise(resolve => setTimeout(resolve, 600));
  }
  throw new Error('等待连接检查超时，没有提交这次设置。请稍后再点「检查连接」。');
}
globalThis.OfferFeishuCheck = { channelLost, reloadHelp, requestApiAccess, inspectConnection };
})();
