// 可选的本地 Jev 代理。扩展默认直连官方接口，不需要启动它。
import { createServer } from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import '../jev-mapping.js';
const HOST = '127.0.0.1';
const PORT = Math.max(1, Math.min(65535, Number(process.env.OFFER_AI_PORT) || 8787));
const API_KEY = process.env.TYPESAFE_API_KEY || '';
const TOKEN = process.env.OFFER_PROXY_TOKEN || '';
const Jev = globalThis.OfferJevMapping;
function authorized(request) {
  const provided = Buffer.from(String(request.headers.authorization || '').replace(/^Bearer\s+/i, ''));
  const expected = Buffer.from(TOKEN);
  return expected.length > 0 && provided.length === expected.length && timingSafeEqual(provided, expected);
}
function send(response, status, body) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  response.end(JSON.stringify(body));
}
async function handleRequest(request, response) {
  if (request.method !== 'POST' || request.url !== '/v1/field-mappings') return send(response, 404, { error: 'Not found' });
  if (!authorized(request)) return send(response, 401, { error: '访问令牌无效' });
  try {
    const chunks = []; let size = 0;
    for await (const chunk of request) {
      size += chunk.length;
      if (size > 700000) throw new Error('请求内容过大');
      chunks.push(chunk);
    }
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    const result = await Jev.request(body.context, { apiKey: API_KEY });
    send(response, 200, result);
  } catch { send(response, 502, { error: 'Jev 代理请求失败，请检查配置与网络' }); }
}
if (!API_KEY || !TOKEN) {
  console.error('启动失败：请设置 TYPESAFE_API_KEY 和 OFFER_PROXY_TOKEN。');
  process.exitCode = 1;
} else createServer(handleRequest).listen(PORT, HOST, () => console.log(`OfferRich Jev 代理已启动：http://${HOST}:${PORT}`));
