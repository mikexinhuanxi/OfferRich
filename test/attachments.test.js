import test from "node:test";
import assert from "node:assert/strict";
import "../attachment-schema.js";

const { ATTACHMENT_DEFINITIONS, isAllowedAttachmentFile, normalizeAttachments } = globalThis.OfferAttachmentSchema;

test("三类附件分别声明名称、入口和格式限制", () => {
  assert.deepEqual(Object.keys(ATTACHMENT_DEFINITIONS), ["resume", "cetCertificate", "studentStatusReport"]);
  assert.equal(ATTACHMENT_DEFINITIONS.resume.formatHint, "PDF、Word（.doc/.docx）或图片");
  assert.equal(ATTACHMENT_DEFINITIONS.cetCertificate.formatHint, "仅支持 PDF");
  assert.equal(ATTACHMENT_DEFINITIONS.studentStatusReport.formatHint, "仅支持 PDF");
  assert.match(ATTACHMENT_DEFINITIONS.resume.accept, /\.docx/);
  assert.match(ATTACHMENT_DEFINITIONS.resume.accept, /image/);
  assert.equal(ATTACHMENT_DEFINITIONS.cetCertificate.accept, ".pdf,application/pdf");
  assert.equal(ATTACHMENT_DEFINITIONS.studentStatusReport.accept, ".pdf,application/pdf");
});

test("附件格式校验不允许简历文本或 PDF 附件使用 Word/图片", () => {
  assert.equal(isAllowedAttachmentFile("resume", { name: "resume.pdf", type: "application/pdf" }), true);
  assert.equal(isAllowedAttachmentFile("resume", { name: "resume.docx", type: "application/octet-stream" }), true);
  assert.equal(isAllowedAttachmentFile("resume", { name: "resume.png", type: "image/png" }), true);
  assert.equal(isAllowedAttachmentFile("resume", { name: "resume.txt", type: "text/plain" }), false);
  assert.equal(isAllowedAttachmentFile("cetCertificate", { name: "cet.docx", type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" }), false);
  assert.equal(isAllowedAttachmentFile("cetCertificate", { name: "cet.pdf", type: "application/pdf" }), true);
  assert.equal(isAllowedAttachmentFile("studentStatusReport", { name: "report.jpg", type: "image/jpeg" }), false);
  assert.equal(isAllowedAttachmentFile("studentStatusReport", { name: "report.pdf", type: "application/octet-stream" }), true);
});

test("附件存储兼容旧版单个简历对象并只保留已知类型", () => {
  const legacy = { name: "resume.pdf", dataUrl: "data:application/pdf;base64,AA==" };
  assert.deepEqual(normalizeAttachments(legacy), { resume: legacy });
  const stored = {
    resume: legacy,
    cetCertificate: { name: "cet.pdf", dataUrl: "data:application/pdf;base64,AA==" },
    unknown: { name: "other.pdf", dataUrl: "data:application/pdf;base64,AA==" }
  };
  assert.deepEqual(Object.keys(normalizeAttachments(stored)), ["resume", "cetCertificate"]);
});
