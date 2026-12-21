export function makeHttpTransport(base = "") {
  let token = null;
  return {
    mode: "http",
    async request(method, path, body) {
      const headers = { "Accept": "application/json" };
      if (token) headers["Authorization"] = "Bearer " + token;
      if (body !== undefined && method !== "GET") headers["Content-Type"] = "application/json";
      let res;
      try {
        res = await fetch(base + path, {
          method,
          headers,
          body: body !== undefined && method !== "GET" ? JSON.stringify(body) : undefined
        });
      } catch {
        return { status: 0, body: { error: { code: "NETWORK", message: "сервер недоступен" } } };
      }
      let data = null;
      try {
        data = await res.json();
      } catch {
        data = { error: { code: "BAD_RESPONSE", message: "ответ не является JSON" } };
      }
      if (res.ok && method === "POST" && path === "/api/session") token = data.token;
      if (method === "DELETE" && path === "/api/session") token = null;
      return { status: res.status, body: data };
    }
  };
}