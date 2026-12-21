import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import '../company-bookmarks.js';
import '../feishu-core.js';
import '../feishu-personal.js';

// 只读检查飞书「仅文档结构」导出物，不在扩展运行时解析或改写签名文件。
const path = 'assets/feishu-guide/offerrich-job.base';
const file = JSON.parse(await readFile(new URL('../' + path, import.meta.url), 'utf8'));
const unpack = value => JSON.parse(gunzipSync(Buffer.from(value, 'base64')));
const decode = value => JSON.parse(Buffer.from(value, 'base64'));
const snapshots = unpack(file.gzipSnapshot).map(item => item.schema);
const tables = Object.fromEntries(snapshots.map(({ data, tableMap }) => [tableMap[data.table.meta.id].name, data.table]));
const schema = globalThis.OfferPersonalFeishu.schema;
const jobs = tables[schema.name], events = tables['OfferRich 面试与笔试'];
const fields = table => Object.fromEntries(Object.entries(table.fieldMap).map(([id, field]) => [field.name, id]));
const view = (table, name) => Object.values(table.viewMap).find(v => v.name === name && !v.bizType);

test('向导内置飞书空模板，十列与插件同名同类型，单选项和次序一致', async () => {
  const html = await readFile(new URL('../feishu-personal.html', import.meta.url), 'utf8');
  const panel = html.split('id="connected"')[1].split('</section>')[0];
  assert.match(panel.split('<details')[0], /id="create-connected"[^>]*>一键创建求职表</);
  assert.match(panel, /无需断开连接/);
  assert.match(html, /id="create-template"[^>]*>一键创建求职表</);
  assert.equal(html.split('href="' + path + '" download="OfferRich 求职管理.base"').length, 3);
  assert.ok(html.includes('href="https://www.feishu.cn/base"'));
  assert.ok(file.sign);
  assert.equal(snapshots.length, 2);
  const automation = unpack(file.gzipAutomation);
  assert.ok(Array.isArray(automation) && automation.length === 0);
  for (const { data } of snapshots) {
    assert.equal(data.table.meta.recordsNum, 0);
    assert.equal(data.table.meta.archiveRecordsNum || 0, 0);
    assert.equal(Object.keys(data.recordMap || {}).length, 0);
    assert.equal(Object.keys(data.recordMeta || {}).length, 0);
  }
  const dashboards = unpack(file.gzipDashboard);
  const layers = [snapshots, unpack(file.gzipExtraInfo), dashboards, ...dashboards.flatMap(board =>
    [decode(board.snapshot), ...board.charts.map(chart => decode(chart.snapshot))])];
  const content = JSON.stringify(layers);
  // 失败时也不把导出件或命中内容写入公开日志。
  assert.equal(/示例公司|日程示例|demo-id-|https?:\/\/|@|tenant_access_token|app_secret|user_access_token|Bearer\s|\/Users\//i.test(content), false);
  const ids = fields(jobs);
  assert.equal(Object.keys(ids).length, schema.fields.length);
  assert.equal(jobs.primaryKey, ids.公司名称);
  for (const column of schema.fields) {
    const field = jobs.fieldMap[ids[column.field_name]];
    assert.equal(field.type, column.type, column.field_name);
    if (column.type === 3) assert.deepEqual(field.property.options.map(v => v.name), column.property.options.map(v => v.name));
  }
  assert.deepEqual(jobs.views.map(id => jobs.viewMap[id].name), ['全部投递', '收录日历', '阶段看板', '已获 Offer']);
  assert.equal(view(jobs, '阶段看板').property.group[0].fieldId, ids.当前阶段);
  checkFilter(view(jobs, '已获 Offer').property.filterInfo, '当前阶段', 'Offer');
});

function checkFilter(filter, name, label) {
  const id = fields(jobs)[name];
  const [rule] = filter.conditions;
  assert.equal(rule.fieldId, id);
  assert.equal(rule.operator, 'is');
  assert.deepEqual(rule.value, [jobs.fieldMap[id].property.options.find(item => item.name === label).id]);
}
function checkCalendar(table, calendar, start, end, color) {
  assert.equal(calendar.type, 7);
  const ids = fields(table), config = calendar.property.calendarConfig;
  for (const date of [start, end]) assert.equal(table.fieldMap[ids[date]].type, 5);
  assert.equal(config.timeBarColor.selectFieldId, ids[color]);
  assert.deepEqual(config.timeBarValue.timingValue, { startDateFieldId: ids[start], endDateFieldId: ids[end] });
}

test('两个独立日历和仪表盘日历块保留起止时间与分色，九个组件分别绑定正确数据源', () => {
  checkCalendar(jobs, view(jobs, '收录日历'), '收录时间', '收录时间', '当前阶段');
  checkCalendar(events, view(events, '面试与笔试日历'), '开始时间', '结束时间', '环节');
  const [board] = unpack(file.gzipDashboard);
  assert.equal(board.charts.length, 9);
  assert.ok(snapshots.some(s => Object.values(s.base.blockInfos).some(info => info.name === '求职总览')));
  const widgets = Object.values(decode(board.snapshot).map).filter(item => item.name);
  const charts = Object.fromEntries(widgets.map(({ data, name }) => {
    const config = decode(board.charts.find(chart => chart.token === data.token).snapshot);
    const { refMap, dataCondition } = JSON.parse(config.dataSources[0].rangeDefinition);
    assert.equal(refMap[dataCondition.tableId], (name === '面试与笔试日历' ? events : jobs).meta.id, name);
    assert.equal(dataCondition.seriesArray, 'COUNTA');
    return [name, { type: data.chartType, tableView: config.tableView, ...dataCondition }];
  }));
  const calendar = charts['面试与笔试日历'].tableView;
  assert.equal(calendar.tableId, events.meta.id);
  checkCalendar(events, events.viewMap[calendar.viewId], '开始时间', '结束时间', '环节');
  for (const name of ['收录总数', '进行中', '面试阶段', '已获 Offer']) assert.equal(charts[name].type, 'statistic');
  assert.equal(charts.收录总数.source.type, 'ALL');
  checkFilter(charts.进行中.source.filterInfo, '记录状态', '进行中');
  checkFilter(charts.面试阶段.source.filterInfo, '当前阶段', '面试中');
  checkFilter(charts['已获 Offer'].source.filterInfo, '当前阶段', 'Offer');
  for (const [name, type, column] of [
    ['当前阶段分布', 'funnel', '当前阶段'], ['每日收录趋势', 'line', '收录时间'],
    ['投递类型分布', 'ring', '投递类型'], ['企业类型分布', 'ring', '企业类型']
  ]) {
    assert.equal(charts[name].type, type);
    assert.equal(charts[name].group[0].fieldId, fields(jobs)[column]);
  }
  assert.equal(charts.每日收录趋势.group[0].groupType, 'DATE_YEAR_MONTH_DAY');
});
