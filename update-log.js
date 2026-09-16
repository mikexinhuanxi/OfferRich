(() => {
if (globalThis.OfferUpdateLog) return;

const UPDATE_LOG_STORAGE_KEY = "offerPendingUpdateLog";
const UPDATE_LOGS = Object.freeze({
  "1.3.1": Object.freeze({
    title: "修复日期选择弹层闪退",
    date: "2026-09-16",
    summary: "修复在双月历或单月历中点选年份、月份后弹层被误收起的问题，选择日期时可以继续留在当前弹层内完成操作。",
    items: Object.freeze([
      "点年份进入年份选择、点具体年份进入月份选择后，弹层不再因为网格重绘而误判为外部点击。",
      "双月历和单月历共用同一套事件路径保护，日期选择、年/月切换和弹层关闭行为保持原有规则。",
      "本次修复只改变本地设置页日期弹层的交互稳定性，不改变 YYYY-MM-DD 存储格式或自动填写契约。"
    ])
  }),
  "1.3.0": Object.freeze({
    title: "一键导出投递表格",
    date: "2026-09-16",
    summary: "投递记录新增一键导出功能，可以把当前筛选结果保存为本地 CSV 表格，方便整理和复盘求职进展。",
    items: Object.freeze([
      "在投递记录页点击“导出表格”，即可导出当前阶段、关键词、企业类型、投递类型和日期筛选后的记录。",
      "导出表格包含投递时间、公司、岗位、地点、当前阶段、记录状态、企业类型、投递类型、备注和链接等信息。",
      "文件使用 UTF-8 CSV 格式并兼容 Excel / WPS，导出过程只在本地生成下载文件，不上传投递记录。",
      "此前的简历管理、投递分类、看板 / 列表和可视化功能继续保留。"
    ])
  }),
  "1.2.0": Object.freeze({
    title: "投递记录分类",
    date: "2026-09-16",
    summary: "投递记录新增企业类型和投递类型，方便区分国企、私企、外企、事业编以及秋招、春招、实习等求职路径。",
    items: Object.freeze([
      "添加或编辑投递记录时，可以选择企业类型：国企、私企、外企、事业编、公务员 / 行政编或其他。",
      "添加或编辑投递记录时，可以选择投递类型：秋招、春招、日常实习、可转正实习、日常社招或其他。",
      "设置页支持按企业类型和投递类型筛选，卡片、列表和网页浮窗都会展示已选择的分类。",
      "旧投递记录保持不变，未设置分类的记录可以继续使用并随时补充；简历管理、日历弹层和自定义信息等已有功能继续保留。"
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
