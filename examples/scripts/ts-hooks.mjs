// The module hooks the build-time checks share: Node can strip TypeScript types
// by itself, but it cannot transform JSX, and it does not resolve the
// extensionless relative imports the packages use. Nothing here touches the DOM,
// so a check that must run *without* one (the SSR gate) can import this alone.
//
// Three scripts use it:
//   examples/scripts/harness.mjs   DOM + mounting (prerender, check-a11y)
//   ../../scripts/check-ssr.mjs    React's server renderer, no DOM at all
//   ../../scripts/check-a11y.mjs   via the harness

import { registerHooks } from "node:module";
import { existsSync, readFileSync } from "node:fs";
import { dirname, extname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { JSDOM } from "jsdom";
import ts from "typescript";

const RESOLVE_SUFFIXES = [".ts", ".tsx", ".js", ".jsx", ".mjs", ".json"];

/** The file a relative specifier would name if Node allowed the omissions TS does. */
function candidatesFor(baseDir, specifier) {
  const absolute = resolve(baseDir, specifier);
  const found = [];
  if (extname(absolute)) {
    found.push(absolute);
  }
  for (const suffix of RESOLVE_SUFFIXES) {
    found.push(absolute + suffix);
    found.push(join(absolute, "index" + suffix));
  }
  return found;
}

const transpileOptions = {
  target: ts.ScriptTarget.ES2022,
  module: ts.ModuleKind.ESNext,
  moduleResolution: ts.ModuleResolutionKind.Bundler,
  jsx: ts.JsxEmit.ReactJSX,
  esModuleInterop: true,
  isolatedModules: true,
  sourceMap: false,
  inlineSourceMap: false,
};

registerHooks({
  resolve(specifier, context, nextResolve) {
    try {
      return nextResolve(specifier, context);
    } catch (error) {
      // Only the relative, extensionless imports the packages actually use.
      if (!specifier.startsWith(".") || context.parentURL === undefined) {
        throw error;
      }
      const baseDir = dirname(fileURLToPath(context.parentURL));
      for (const candidate of candidatesFor(baseDir, specifier)) {
        if (existsSync(candidate)) {
          return { url: pathToFileURL(candidate).href, shortCircuit: true };
        }
      }
      throw error;
    }
  },
  load(url, context, nextLoad) {
    if (!url.endsWith(".ts") && !url.endsWith(".tsx")) {
      return nextLoad(url, context);
    }
    const fileName = fileURLToPath(url);
    const source = readFileSync(fileName, "utf8");
    const output = ts.transpileModule(source, { fileName, compilerOptions: transpileOptions });
    return { format: "module", source: output.outputText, shortCircuit: true };
  },
});
