/**
 * Patches Express 4's internal Layer so that async route handlers that throw
 * (or return a rejected promise) automatically forward the error to next().
 * Without this, Express 4 silently drops the error and sends no response,
 * causing the client to receive an empty body → JSON parse error.
 */
import { createRequire } from "module";
const require = createRequire(import.meta.url);

export function patchAsyncErrors() {
  const Layer = require("express/lib/router/layer");

  // Express's own handle_request discards the handler's return value, so the handler has
  // to be called here to get at its promise. Otherwise a rejection kills the process.
  Layer.prototype.handle_request = function (
    this: { handle: (...args: unknown[]) => unknown },
    req: unknown,
    res: unknown,
    next: (err?: unknown) => void
  ) {
    const handle = this.handle;
    if (handle.length > 3) return next(); // error handlers are skipped on the normal path
    try {
      const ret = handle(req, res, next);
      if (ret && typeof (ret as Promise<unknown>).catch === "function") {
        (ret as Promise<unknown>).catch(next);
      }
    } catch (err) {
      next(err);
    }
  };
}
