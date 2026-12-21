(() => {
const JEV_ENDPOINT = "https://api.typesafe.ai/v1/systemone";
function endpointToPermissionPattern(endpoint) {
  try {
    const url = new URL(endpoint);
    if (url.href === JEV_ENDPOINT && !url.username && !url.password) return { pattern: "https://api.typesafe.ai/*", error: "" };
  } catch {}
  return { pattern: "", error: "只允许访问 Jev 官方 API" };
}
globalThis.OfferAiPermissions = Object.freeze({ JEV_ENDPOINT, endpointToPermissionPattern });
})();
