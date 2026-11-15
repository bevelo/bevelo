# Prerendering the examples, so the docs show markup before they mount

The reference kit renders every example to HTML in Node and the docs show that HTML until the
example mounts. Ours renders only in the browser, so the docs are blank until JavaScript runs.

## Files
- examples/scripts/prerender.mjs   (new; the build step)
- examples/package.json            (edit: add a `prerender` script, and `jsdom` + `react-dom` as devDependencies if they are not already resolvable)
- apps/docs/src/prerendered.json   (generated output, committed)
- apps/docs/src/main.tsx           (edit: show the prerendered HTML, with a way to mount the live example)

The framework packages are not installable offline; jsdom and react-dom are (check first with
`node -e "require.resolve('jsdom')"` from the repo root).

## The script
1. Create a JSDOM for the process and install its globals (`window`, `document`, `navigator`,
   `HTMLElement`, `Element`, `Node`, `getComputedStyle`, `matchMedia` stub, `ResizeObserver` stub,
   `IntersectionObserver` stub). The kit's components create DOM eagerly, so this is enough.
2. Import the registry (`../src/index.ts` via the workspace alias `@ui-kit/examples` — or read
   `src/index.ts` and import the component modules directly if the alias does not resolve in Node;
   use whatever works, and say which in the header).
3. For each example, render it with React's `createRoot` inside an `act()` and wait a microtask;
   serialize `container.innerHTML`. Skip and report examples that throw (never fail the build for
   one example: a static preview is an optimisation).
4. Write `apps/docs/src/prerendered.json` as `{ "<example-id>": "<html>" }`, sorted by key, with a
   header comment in the README/spec that it is generated (`pnpm --filter @ui-kit/examples prerender`).

## The docs
- The example block renders the prerendered HTML inside a container styled like the stage, with a
  small toggle: **Static** (the HTML) and **Live** (mounts the real example). Default to Live when
  JavaScript is available? No: default to Static so the first paint is real markup, and mount on
  the user's click or when the block scrolls into view (choose one, document it, keep it simple).
- If an example has no prerendered HTML, render it live immediately.
- The stage must look identical either way: same class names, same layout.

## Acceptance
- `pnpm --filter @ui-kit/examples prerender` writes the JSON for all 59 components' examples (or
  reports the ones it skipped, with the reason).
- `pnpm --filter @ui-kit/docs typecheck` and `pnpm build` pass.
- Viewing the docs with JavaScript disabled still shows the examples' markup (assert it by
  inspecting the built HTML: the JSON is imported, so the markup is in the bundle; the assertion
  is that the static branch is what renders on the first paint — verify in a headless browser by
  checking the stage's innerHTML before hydration runs, or by unit-testing that the static branch
  is chosen when `prerendered.json` has the id).

Write ONLY the files listed. Never edit components or other packages. Report: files, what the
script rendered/skipped, how the docs choose static vs live, and anything you could not do.