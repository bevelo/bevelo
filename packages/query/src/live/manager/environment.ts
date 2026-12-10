// Server-environment override singleton for SSR detection.

export class EnvironmentManager {
  #server: boolean | undefined;

  isServer(): boolean {
    return this.#server ?? (typeof window === "undefined" || "Deno" in globalThis);
  }

  setIsServer(isServer: boolean): void {
    this.#server = isServer;
  }

  reset(): void {
    this.#server = undefined;
  }
}

export const environmentManager = new EnvironmentManager();

/**
 * True outside a DOM (including Deno), matching TanStack Query's `isServer`
 * constant. It belongs to the live layer: the check reads the global object.
 */
export const isServer: boolean = environmentManager.isServer();
