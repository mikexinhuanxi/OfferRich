import '../jev-mapping.js';
import { fixture, cases, headings, heldoutCases } from './fixtures/jev-semantics.mjs';
const Jev = globalThis.OfferJevMapping;
if (!process.env.TYPESAFE_API_KEY) throw new Error('请通过环境变量 TYPESAFE_API_KEY 提供测试密钥');
const started = Date.now();
const sampleCases = process.env.JEV_SMOKE_SET === 'heldout' ? heldoutCases : cases;
const sampleHeadings = process.env.JEV_SMOKE_SET === 'heldout' ? [] : headings;
const context = fixture();
if (process.env.JEV_SMOKE_SET === 'heldout') {
  context.targets = sampleCases.map(([, label, section, , options = []], targetIndex) => ({ targetIndex, targetSignature: 'heldout-' + targetIndex, label, section, options, controlType: options.length ? 'combobox' : 'input', inputType: 'text' }));
  context.pageSections = [];
}
const plan = Jev.buildPlan(context);
const answers = {}; const models = new Set();
const result = await Jev.request(context, { apiKey: process.env.TYPESAFE_API_KEY,
  fetchImpl: async (...args) => {
    const response = await fetch(...args);
    if (!response.ok) return response;
    const payload = await response.json();
    models.add(payload.model);
    Object.assign(answers, payload.answers);
    return { ok: true, json: async () => payload };
  }
});
let correct = 0; let rawCorrect = 0;
const rows = sampleCases.map(([name, label, section, expected], index) => {
  const selected = result.mappings.filter(m => m.targetIndex === index).map(m => m.entryKey);
  const answer = answers['field_' + index];
  const rawKeys = plan.groups.get(answer?.choice)?.map(f => f.entryKey) || [];
  const rawPass = expected ? rawKeys.includes(expected) : answer?.choice === 'none';
  const pass = expected ? selected.length === 1 && selected[0] === expected : selected.length === 0;
  if (pass) correct++; if (rawPass) rawCorrect++;
  return { case: name, expected, choice: answer?.choice, confidence: answer?.confidence,
    probability: answer?.probabilities?.[answer.choice], accepted: selected, pass, rawPass };
});
for (const [index, [title, expected]] of sampleHeadings.entries()) {
  const selected = result.sectionMappings.find(m => m.pageSection === title)?.sectionId || null;
  const answer = answers['section_' + index];
  const rawPass = expected ? answer?.choice === expected : answer?.choice === 'none';
  const pass = selected === expected;
  if (pass) correct++; if (rawPass) rawCorrect++;
  rows.push({ case: title, expected, choice: answer?.choice, confidence: answer?.confidence,
    probability: answer?.probabilities?.[answer.choice], accepted: selected, pass, rawPass });
}
console.log(JSON.stringify({ promptVersion: Jev.PROMPT_VERSION, set: process.env.JEV_SMOKE_SET || 'development', elapsedMs: Date.now() - started, model: [...models], sampleCount: rows.length, rawCorrect, acceptedCorrect: correct,
  boundary: '合成结构 API 测试，不是招聘网页填写验收', rows }, null, 2));
if (rows.some(r => !r.pass || !r.rawPass)) process.exitCode = 1;
