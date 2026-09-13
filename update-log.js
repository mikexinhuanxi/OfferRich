(() => {
if (globalThis.OfferUpdateLog) return;

const UPDATE_LOG_STORAGE_KEY = "offerPendingUpdateLog";
const UPDATE_LOGS = Object.freeze({
  "1.0.2": Object.freeze({
    title: "简历管理、日历弹层与自定义信息",
    date: "2026-09-13",
    summary: "OfferRich 支持保存多份简历并一键上锁，简历里的日期全部改为可跨年跨月的日历弹层，自定义资料也能带进浮窗手动填写。",
    items: Object.freeze([
      "编辑简历页新增“简历管理”：保存多份简历、设为默认、复制、重命名和删除，网页自动填写使用“默认简历”。",
      "简历支持上锁：锁定后资料表单只读、不能改名或删除，顶栏常驻提醒可一键上锁/解锁。",
      "起止日期改为双月历弹层：开始与结束时间同屏选择，结束日期可勾选“至今”。",
      "生日、到岗时间、获奖时间等单个日期也改为日历弹层，选中即写入。",
      "日历支持跨年/跨月翻页：点年份选年、点月份直接选月；投递记录的时间筛选同步升级。",
      "手动填写浮窗新增“自定义信息”分区，显示设置页保存的小标题和内容，支持单击复制、双击写入。",
      "扩展更新后会自动打开设置页并弹出本次更新日志。"
    ])
  })
});

function getUpdateLog(version) {
  const normalizedVersion = String(version || "").trim();
  const known = UPDATE_LOGS[normalizedVersion];
  if (known) return { version: normalizedVersion, ...known, items: [...known.items] };
  return {
    version: normalizedVersion || "当前版本",
    title: "OfferRich 更新完成",
    date: "",
    summary: "扩展已更新，欢迎查看最新功能。",
    items: ["本次更新的详细内容请以后续版本发布说明为准。"]
  };
}

globalThis.OfferUpdateLog = Object.freeze({
  UPDATE_LOG_STORAGE_KEY,
  getUpdateLog
});
})();
