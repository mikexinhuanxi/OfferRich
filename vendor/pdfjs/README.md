# Bundled PDF.js

Upstream: https://github.com/mozilla/pdf.js
Distribution: https://registry.npmjs.org/pdfjs-dist/-/pdfjs-dist-6.4.299.tgz
Version: 6.4.299 (fixed, retrieved 2026-10-16)
NPM integrity: sha512-AVl138zALtfaAPvADulE0PZThbYzCBS79nL4pOSL/6Sm/4AH5A21BD9VHt97OlCuzJuCpmeZtAtkinisF4Vb1g==

Development sources copied without modification: legacy/build/pdf.min.mjs, legacy/build/pdf.worker.min.mjs, cmaps/, standard_fonts/, wasm/, LICENSE. No runtime CDN, no install scripts. Keep all included third-party licenses. Only the rendering API is used; no PDF scripting manager, actions or form submission are enabled. WASM decodes document images and color profiles under the extension CSP.

The official legacy build includes upstream compatibility polyfills (including Math.sumPrecise) so browsers without the latest numeric APIs still render fonts correctly. The rest of the application uses native ESM and Canvas.

OfferRich release builds group the 168 CMaps into six local DEFLATE files and adapt only the worker’s CMap read call. Font paths and image decoders stay intact. The unused QuickJS loader and binary are excluded. See scripts/pack-pdf-cmaps.mjs in the project source.
