# 本地 Word 预览依赖

- docx-preview **0.4.1**：https://github.com/VolodymyrBaydalka/docxjs ，Apache-2.0，许可证见 `docx-preview.LICENSE`。
- JSZip **3.10.2**：https://github.com/Stuk/jszip ，本项目按 MIT 使用，双许可原文见 `jszip.LICENSE`。

脚本原样取自对应版本的官方 npm 包 `dist/*.min.js`，只在 Word 沙箱内本地加载，不使用 CDN。docx-preview 渲染 HTML，导出由浏览器原生打印完成，不保证与 Microsoft Word 排版完全相同。
