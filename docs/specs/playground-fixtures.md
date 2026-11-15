# The playground becomes the reference's fixture harness

Read /Users/milo/work/ui-sdk-repo freely. Network works for pnpm add. Running agents: panel-slots (core), react-parts-api (react examples/components/color-picker+slider+tabs), control-shape (core switch/checkbox/radio/color-picker DOM). Do not edit their files.

Reference `apps/playground` is a fixture harness, not a gallery:

    src/main.ts    reads ?fixture=<name>&framework=<react|vue|svelte|solid|web> and mounts that fixture
    src/index.ts   an index page listing every fixture and every framework that has one
    src/fixtures/  one directory per component: <framework>.tsx/.ts + <framework>-ssr.ts(x) + the
                   component's own styles.css
    src/ssr/       react/vue/svelte server-render entries

Ours is a 115-tile gallery. Port the harness.

## Files (yours)
- apps/playground/src/{main.ts,index.tsx,index.css,ssr/*} (replacing main.tsx)
- apps/playground/src/fixtures/<component>/{react,vue,solid,svelte}.{tsx,ts} - generated from the
  example trees we already have (`examples/components/<name>/<framework>/<variant>`): a fixture module
  exports the example and its options, so the harness can mount `?fixture=button&framework=vue`
- apps/playground/vite.config.ts, package.json, tsconfig.json
- e2e/tests/playground.spec.ts (rewrite: assert the index lists fixtures, and that five fixtures mount
  in five frameworks)

## Rules
- The gallery's content is not lost: the sink tiles already exist in apps/docs (`/sink`). Delete the
  tile modules from the playground only after the docs sink renders the same 115 tiles (check, then say
  what you removed).
- The harness must work for every framework we ship examples for (react, vue, solid, svelte) and report
  a missing framework honestly instead of blanking.
- Ported example CSS lives in examples/styles/** (another agent's files); the fixture's own styles.css
  may be empty or import it - do not duplicate rules.

## Acceptance
- `pnpm --filter @ui-kit/playground build` twice; `pnpm test:e2e` green; screenshots of
  `?fixture=button&framework=react|vue|solid|svelte` and of the index page (/tmp/fixtures/).
- Report: fixture count, which frameworks each fixture has, what replaced the gallery.