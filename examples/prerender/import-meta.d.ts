// Vite's import.meta.glob, typed locally: the examples package does not depend on
// Vite's client types, and these four prerender scripts are the only users.
interface ImportMeta {
  glob<T = unknown>(
    pattern: string | readonly string[],
    options?: { readonly eager?: boolean; readonly import?: string; readonly query?: string },
  ): Record<string, T>;
}
