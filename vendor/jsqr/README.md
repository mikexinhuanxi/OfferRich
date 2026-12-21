# jsQR 1.4.0

- Upstream: https://github.com/cozmo/jsQR
- Package: https://registry.npmjs.org/jsqr/-/jsqr-1.4.0.tgz
- License: Apache-2.0, retained in LICENSE.
- Original development source dist/jsQR.js, SHA-256: bc40c8a15196236b2314db0856f72ca0b49980cd5413b8c852a7349f5fee0859
- Release builds minify whitespace with esbuild and retain the license.
- Used only for local decoding in the extension background service worker. No CDN, camera, or image upload. A dragged web image may be fetched from its original address for decoding.
