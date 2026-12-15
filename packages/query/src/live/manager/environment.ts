// Server-environment override singleton for SSR detection.

export class EnvironmentManager {
  #server: boolean | undefined;

  isServer() {
    return this.#server ?? (typeof window === "undefined" || "Deno" in globalThis);
  }

  setIsServer(isServer: boolean) {
    this.#server = isServer;
  }

  reset() {
    this.#server = undefined;
  }
}

export const environmentManager = /* @__PURE__ */ new EnvironmentManager();

/**
 * True outside a DOM (including Deno), matching TanStack Query's `isServer`
 * constant. It belongs to the live layer: the check reads the global object.
 */
export const isServer: boolean = /* @__PURE__ */ environmentManager.isServer();
