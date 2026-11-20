// Ported from the reference docs' lib/frameworks.ts: the docs' framework
// names mapped to the labels and code facts the chrome and snippets show.
// (lib/frameworks.ts in this app is the server-side examples reader; this
// module is the client-safe metadata half, named apart so the two never mix.)

const frameworks = {
  react: { label: "React", short: "React", example: "react", ext: "tsx", lang: "tsx" },
  vue: { label: "Vue", short: "Vue", example: "vue", ext: "vue", lang: "vue" },
  svelte: { label: "Svelte", short: "Svelte", example: "svelte", ext: "svelte", lang: "svelte" },
  "web-components": { label: "Web Components", short: "Web", example: "web", ext: "ts", lang: "ts" },
  solid: { label: "Solid", short: "Solid", example: "solid", ext: "tsx", lang: "tsx" },
} as const;

type Framework = keyof typeof frameworks;

const frameworkIds = Object.keys(frameworks) as Framework[];

function isFramework(value: string): value is Framework {
  return value in frameworks;
}

const isCallback = (name: string) => /^on[A-Z]/.test(name);

/** A callback's name as a framework writes it: `onOpenChange` in React, Svelte
 * and Solid, `@open-change` in Vue, and the `openchange` event on web components. */
function callbackIn(name: string, framework: Framework) {
  if (!isCallback(name)) {
    return name;
  }
  const words = name.slice(2);
  if (framework === "vue") {
    return `@${words.replace(/(?<!^)([A-Z])/g, "-$1").toLowerCase()}`;
  }
  if (framework === "web-components") {
    return words.toLowerCase();
  }
  return name;
}

export { callbackIn, type Framework, frameworkIds, frameworks, isCallback, isFramework };
