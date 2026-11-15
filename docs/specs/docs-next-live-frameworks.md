# docs-next: run the framework examples live

Network works; install with `pnpm add` inside your package (never --offline). Sibling agents edit other packages; write only your files.

The framework tabs in apps/docs-next currently show generated source. The adapters exist and the
frameworks install, so the tabs can **run** a real Vue, Solid or Svelte component next to the React
one. Also give each framework its own component pages.

## Files (apps/docs-next unless stated)
- src/components/framework-example.tsx (client component that mounts the framework variant: it
  imports the generated files under examples/components/<name>/<framework>/<variant>.<ext> via
  import.meta.glob-like dynamic import - in Next use a generated module map instead: a build script
  writes src/generated/framework-examples.ts listing {component, framework, load: () => import(...)})
- scripts/generate-framework-examples.mjs (the map; runs before build)
- vue/solid/svelte runtimes: install `vue`, `solid-js`, `svelte` in apps/docs-next and mount through
  @ui-kit/vue, @ui-kit/solid, @ui-kit/svelte in client components
- src/app/for/[framework]/components/[name]/page.tsx (one page per framework x component, static)
- src/app/for/[framework]/page.tsx (link to those pages)
- src/components/example.tsx (tabs render the live framework example, with the source toggle kept)

## Rules
- Each framework example is a real component from the generated tree; if a framework has no example
  for that component, the tab stays a source panel and says so.
- SSR must not break: the framework mount happens in a client component with an effect (no SSR of
  Vue/Solid/Svelte trees). `next build` must pass and prerender the React markup.
- Do not edit examples/ or packages/.

## Acceptance
- `pnpm --filter @ui-kit/docs-next build` twice; the route list grows by 61 x 3 = 183 new pages (or
  say exactly how many are generated).
- Playwright/CDP: on a component page, switching to the Vue tab mounts a real Vue-rendered kit
  component (assert the DOM and that the Vue devtools marker or a data attribute is present), same
  for Solid and Svelte; screenshots under /tmp/docs-next-live/.
- Report: how the runtimes are mounted, what the SSR boundary is, what could not run live and why.