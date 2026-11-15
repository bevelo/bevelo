import { vitePreprocess } from "@sveltejs/vite-plugin-svelte";

// The examples are written in TypeScript inside `.svelte` files
// (<script lang="ts">), so the compiler needs the preprocessor to strip it.
// Without this file the Svelte fixtures fail to compile with a TypeScript
// syntax error inside a script block.
export default {
  preprocess: vitePreprocess(),
};
