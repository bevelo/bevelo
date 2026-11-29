import { svelte } from "@sveltejs/vite-plugin-svelte";
import vue from "@vitejs/plugin-vue";
import { globSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin, type UserConfig } from "vite";
import solid from "vite-plugin-solid";

// Builds the docs' live examples, ported from the reference kit's
// examples/vite.config.ts. Each framework's examples under
// examples/components/<name>/<framework>/<variant>.<ext> compile to one ES
// module per example in apps/docs-tanstack/public/examples/<framework>/, with
// a manifest.json the docs pages read to mount them lazily. Every framework but
// web is also rendered to HTML in Node at build time (scripts/build-examples.mjs
// drives the ssr pass); that HTML stands in until the example's own bundle
// mounts, so a page never shows an empty frame.
//
// Run through scripts/build-examples.mjs (`pnpm --filter @ui-kit/docs-tanstack
// examples:build`), once per mode: react, vue, svelte, solid, web, styles.

const here = path.dirname(fileURLToPath(import.meta.url));
const examplesDir = path.resolve(here, "../../examples");
const docsPublic = path.resolve(here, "public/examples");

const solidFiles = ["**/packages/solid/**", "**/components/*/solid/**"];

const builds: Record<string, { ext: string; config?: (ssr: boolean) => UserConfig }> = {
  react: {
    ext: "tsx",
    config: (ssr) => (ssr ? {} : { plugins: [docsReact()] }),
  },
  vue: { ext: "vue", config: () => ({ plugins: [vue()] }) },
  svelte: {
    ext: "svelte",
    config: () => ({
      plugins: [
        svelte({
          onwarn: (warning, handler) => {
            if (warning.code === "state_referenced_locally") {
              return;
            }
            handler(warning);
          },
        }),
      ],
    }),
  },
  solid: {
    ext: "tsx",
    config: (ssr) => ({ plugins: [solid({ include: solidFiles, ssr, dev: false, hot: false })] }),
  },
  web: { ext: "ts" },
};

// The docs hand the React examples their own React, this app's copy, so a page
// runs one React. An import the docs' React lacks fails the build, not the page.
function docsReact(): Plugin {
  const docs = createRequire(path.join(here, "package.json"));
  const provided = ["react", "react/jsx-runtime", "react-dom", "react-dom/client"];
  const prefix = "\0docs-react:";
  return {
    name: "docs-react",
    enforce: "pre",
    resolveId(source) {
      if (!/^react(-dom)?(\/|$)/.test(source)) {
        return;
      }
      if (!provided.includes(source)) {
        this.error(`The docs don't hand ${source} to the examples.`);
      }
      return { id: prefix + source, moduleSideEffects: false };
    },
    load(id) {
      if (!id.startsWith(prefix)) {
        return;
      }
      const source = id.slice(prefix.length);
      const names = Object.keys(docs(source));
      return [
        `const m = globalThis.__docsReact[${JSON.stringify(source)}]`,
        "export default m",
        `export const { ${names.join(", ")} } = m`,
      ].join("\n");
    },
  };
}

const only = process.env.EXAMPLES_ONLY?.split(",");

// The examples' style layer, ported from the reference kit's stylesheet map:
// two shared sheets every example needs (tokens and the scoped base) plus the
// layout scaffolding, then one sheet per component family under
// examples/styles/components/. An example's entry name is
// "<component>/<variant>", so its sheet is the component's own; a component an
// example embeds for its own sake (Calendar inside a date picker) is added by
// name in EXTRA_STYLESHEETS below.
const sharedStylesheets = ["styles/tokens.css", "styles/base.css", "src/styles.css"];

/**
 * Example entries whose component's sheet is not their own name.
 *
 * The ported modules are the reference's examples written against the same component
 * under a distinct registry name (`color-picker-ported` documents `ColorPicker`), so the
 * sheet that paints them is `color-picker.css`. Without this the page loaded only the
 * shared sheets and every part rendered unstyled: measured a 320×0 area, 0×0 sliders and
 * `background: none` on all of them.
 */
const EXTRA_STYLESHEETS: Record<string, string[]> = {
  "color-picker-ported/basic": ["color-picker"],
  "color-picker-ported/swatches": ["color-picker"],
  "color-picker-ported/disabled": ["color-picker"],
};

const stylesheets = new Map(
  globSync(["styles/components/*.css"], { cwd: examplesDir })
    .sort()
    .map((file) => [path.basename(file, ".css"), `styles/components/${path.basename(file)}`]),
);

// Lists each example's stylesheets, so a docs page loads only those: the
// shared ones, its component's, and any EXTRA_STYLESHEETS names the entry needs.
const listStylesheets = (): Plugin => ({
  name: "list-stylesheets",
  generateBundle(_, bundle) {
    const styles: Record<string, string[]> = {};
    for (const entry of Object.values(bundle)) {
      if (entry.type !== "chunk" || !entry.isEntry || entry.name === "mount") {
        continue;
      }
      const component = entry.name.split("/")[0];
      const names = [component, ...(EXTRA_STYLESHEETS[entry.name] ?? [])];
      styles[entry.name] = [
        ...sharedStylesheets,
        ...[...stylesheets.keys()].flatMap((name) =>
          names.includes(name) ? [stylesheets.get(name)!] : [],
        ),
      ];
    }
    this.emitFile({
      type: "asset",
      fileName: "styles.json",
      source: JSON.stringify(styles),
    });
  },
});

export default defineConfig(({ mode, isSsrBuild = false }) => {
  const root = examplesDir;

  if (mode === "styles") {
    return {
      root,
      build: {
        outDir: path.join(docsPublic, "styles"),
        emptyOutDir: true,
        rolldownOptions: {
          input: [...sharedStylesheets, ...[...stylesheets.values()]],
          output: { assetFileNames: "[name]-[hash][extname]" },
        },
        manifest: "manifest.json",
      },
    };
  }

  const framework = mode in builds ? mode : "vue";
  const { ext } = builds[framework];
  const config = builds[framework].config?.(isSsrBuild) ?? {};
  const define = {
    ...config.define,
    "process.env.NODE_ENV": JSON.stringify("production"),
  };

  if (isSsrBuild) {
    return {
      ...config,
      root,
      define,
      ssr: { noExternal: true },
      build: {
        outDir: path.join(examplesDir, "node_modules/.prerender", framework),
        emptyOutDir: true,
        rolldownOptions: {
          input: { [framework]: `prerender/${framework}.ts` },
          onLog: (level, log, handler) =>
            log.code !== "MODULE_LEVEL_DIRECTIVE" && handler(level, log),
        },
      },
    };
  }

  const entries = Object.fromEntries(
    globSync([`components/*/${framework}/*.${ext}`], { cwd: examplesDir })
      .map((file) => [
        file
          .replace(/^components\//, "")
          .replace(new RegExp(`/${framework}/(.+)\\.${ext}$`), "/$1"),
        file,
      ])
      .filter(([name]) => !only || only.includes(name.split("/")[0])),
  );

  return {
    ...config,
    root,
    plugins: [...(config.plugins ?? []), listStylesheets()],
    define,
    build: {
      outDir: path.join(docsPublic, framework),
      emptyOutDir: true,
      lib: {
        entry: { ...entries, mount: `mount/${framework}.ts` },
        formats: ["es"],
        fileName: (_, name) => `${name}-[hash].js`,
      },
      rolldownOptions: {
        output: { minify: true, chunkFileNames: "chunks/[name]-[hash].js" },
        onLog: (level, log, handler) =>
          log.code !== "MODULE_LEVEL_DIRECTIVE" && handler(level, log),
      },
      cssCodeSplit: false,
      manifest: "manifest.json",
    },
  };
});
