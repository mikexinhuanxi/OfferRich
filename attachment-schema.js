(() => {
if (globalThis.OfferAttachmentSchema) return;

const freezeDefinition = (definition) => Object.freeze({
  ...definition,
  extensions: Object.freeze([...definition.extensions]),
  mimeTypes: Object.freeze([...definition.mimeTypes])
});

const ATTACHMENT_DEFINITIONS = Object.freeze({
  resume: freezeDefinition({
    id: "resume",
    label: "附件简历",
    inputId: "resume-attachment",
    statusId: "attachment-status",
    clearId: "clear-attachment",
    accept: ".pdf,.doc,.docx,image/*",
    formatHint: "PDF、Word（.doc/.docx）或图片",
    extensions: ["pdf", "doc", "docx", "jpg", "jpeg", "png", "gif", "webp", "bmp", "svg", "heic", "heif", "avif", "tif", "tiff"],
    mimeTypes: [
      "application/pdf",
      "application/msword",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    ],
    mimePrefixes: ["image/"]
  }),
  cetCertificate: freezeDefinition({
    id: "cetCertificate",
    label: "四六级证书",
    inputId: "cet-certificate-attachment",
    statusId: "cet-certificate-status",
    clearId: "clear-cet-certificate",
    accept: ".pdf,application/pdf",
    formatHint: "仅支持 PDF",
    extensions: ["pdf"],
    mimeTypes: ["application/pdf"],
    mimePrefixes: []
  }),
  studentStatusReport: freezeDefinition({
    id: "studentStatusReport",
    label: "学籍在线验证报告",
    inputId: "student-status-report-attachment",
    statusId: "student-status-report-status",
    clearId: "clear-student-status-report",
    accept: ".pdf,application/pdf",
    formatHint: "仅支持 PDF",
    extensions: ["pdf"],
    mimeTypes: ["application/pdf"],
    mimePrefixes: []
  })
});

function extensionOf(name) {
  const match = String(name ?? "").toLowerCase().match(/\.([a-z0-9]+)$/);
  return match?.[1] || "";
}

function isAllowedAttachmentFile(kind, file) {
  const definition = ATTACHMENT_DEFINITIONS[kind];
  if (!definition || !file) return false;
  const extension = extensionOf(file.name);
  const mimeType = String(file.type ?? "").toLowerCase();
  return definition.extensions.includes(extension)
    || definition.mimeTypes.includes(mimeType)
    || definition.mimePrefixes.some((prefix) => mimeType.startsWith(prefix));
}

function normalizeAttachments(stored) {
  if (!stored || typeof stored !== "object") return {};
  if (stored.dataUrl) return { resume: stored };
  return Object.fromEntries(
    Object.keys(ATTACHMENT_DEFINITIONS)
      .filter((kind) => stored[kind]?.dataUrl)
      .map((kind) => [kind, stored[kind]])
  );
}

globalThis.OfferAttachmentSchema = Object.freeze({
  ATTACHMENT_DEFINITIONS,
  extensionOf,
  isAllowedAttachmentFile,
  normalizeAttachments
});
})();
