(() => {
if (globalThis.OfferUpdateLog) return;

const UPDATE_LOG_STORAGE_KEY = "offerPendingUpdateLog";
const UPDATE_LOGS = Object.freeze({
  "1.3.2": Object.freeze({
    title: "自动填写可靠性修复",
    date: "2026-09-17",
    summary: "收紧填写结果校验，减少下拉误选，保留网页已有内容，并改善停止操作与失败数量显示。",
    items: Object.freeze([
      "短值、名称前缀和相反选项不再因为包含关系被当作相同值；填写后检查实际结果与短暂稳定状态。",
      "下拉选项限定在对应面板内，无法确认归属或存在多个相同候选时跳过；仅输入搜索词不再算填写成功。",
      "数字 0 作为已有内容保留；每项执行及首次写入前再次检查网页已有内容，保留用户刚填写的值。",
      "停止操作会取消等待中的后续点击和写入，准备流程或 AI 返回的旧结果不能重新启动已停止的任务。",
      "失败总数与最近错误摘要分开统计，超过六项时也显示实际数量。",
      "简历 JSON 导入/导出、日期弹层、手动双击填写、上传后复核和原有资料存储继续保留。"
    ])
  }),
  "1.3.1": Object.freeze({
    title: "简历 JSON 导入/导出与日期弹层修复",
    date: "2026-09-16",
    summary: "编辑简历页支持导出当前简历为本地 JSON，并将合法 JSON 导入为新的未上锁简历；同时修复日期弹层在点选年份、月份后被误收起的问题。",
    items: Object.freeze([
      "编辑简历页支持导出当前简历为本地 JSON，也可以导入 OfferRich JSON 为新的未上锁简历。",
      "导入会新增并切换当前编辑简历，不覆盖原简历，也不会改变默认简历。",
      "JSON 文件仅在本地读取和生成，不包含附件、AI 配置或投递记录。",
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
