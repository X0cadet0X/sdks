import { createCore } from "./core.js";
import { createStorage } from "./storage.js";

export function makeLocalTransport() {
  const storage = createStorage();
  const core = createCore(storage);
  let token = null;
  return {
    mode: "html",
    async request(method, path, body) {
      try {
        const data = core.handle(token, method, path, body);
        if (method === "POST" && path === "/api/session") token = data.token;
        if (method === "DELETE" && path === "/api/session") token = null;
        return { status: 200, body: data };
      } catch (error) {
        return { status: error.status || 400, body: { error: { code: error.code || "VALIDATION", message: error.message } } };
      }
    },
    reset() {
      storage.reset();
      token = null;
    }
  };
}