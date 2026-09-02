(function exposeOfferAiPermissions(globalScope) {
  const SUPPORTED_LOCAL_HOSTS = new Set(["127.0.0.1", "localhost"]);
  const SUPPORTED_DASHSCOPE_HOSTS = new Set([
    "dashscope.aliyuncs.com",
    "dashscope-intl.aliyuncs.com",
    "dashscope-us.aliyuncs.com",
    "coding.dashscope.aliyuncs.com"
  ]);

  function isLocalAiEndpoint(endpoint) {
    try {
      const url = new URL(String(endpoint || ""));
      return url.protocol === "http:" && SUPPORTED_LOCAL_HOSTS.has(url.hostname);
    } catch {
      return false;
    }
  }

  function isSupportedAliyunHost(hostname) {
    return SUPPORTED_DASHSCOPE_HOSTS.has(hostname) || hostname.endsWith(".maas.aliyuncs.com");
  }

  function normalizeAliyunApiEndpoint(endpoint) {
    let url;
    try {
      url = new URL(String(endpoint || ""));
    } catch {
      return { endpoint: "", error: "阿里云 API 地址格式不正确" };
    }
    if (url.protocol !== "https:" || !isSupportedAliyunHost(url.hostname)) {
      return { endpoint: "", error: "请输入阿里云百炼控制台提供的 HTTPS API 地址" };
    }
    if (url.username || url.password) {
      return { endpoint: "", error: "API 地址中不能包含账号或密钥" };
    }

    let path = url.pathname.replace(/\/+$/, "");
    if (path.startsWith("/apps/anthropic")) {
      path = "/compatible-mode/v1/chat/completions";
    } else if (path.endsWith("/compatible-mode/v1")) {
      path += "/chat/completions";
    } else if (!path.endsWith("/chat/completions")) {
      return {
        endpoint: "",
        error: "请填写 OpenAI 兼容 Base URL（以 /compatible-mode/v1 结尾）"
      };
    }
    url.pathname = path;
    url.search = "";
    url.hash = "";
    return { endpoint: url.toString(), error: "" };
  }

  function endpointToPermissionPattern(endpoint) {
    let url;
    try {
      url = new URL(String(endpoint || ""));
    } catch {
      return { pattern: "", error: "AI 代理地址格式不正确" };
    }

    if (url.username || url.password) {
      return { pattern: "", error: "API 地址中不能包含账号或密钥" };
    }
    if (url.protocol === "http:" && SUPPORTED_LOCAL_HOSTS.has(url.hostname)) {
      return { pattern: `${url.protocol}//${url.hostname}/*`, error: "" };
    }
    if (url.protocol === "https:" && isSupportedAliyunHost(url.hostname)) {
      return { pattern: `${url.protocol}//${url.hostname}/*`, error: "" };
    }
    return { pattern: "", error: "当前仅允许访问阿里云百炼 API 或本地 AI 代理" };
  }

  globalScope.OfferAiPermissions = Object.freeze({
    endpointToPermissionPattern,
    isLocalAiEndpoint,
    normalizeAliyunApiEndpoint
  });
})(globalThis);
