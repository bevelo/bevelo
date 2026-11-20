# ui-sdk 示例构建管线的可移植性

## Question

ui-sdk 的 `examples/vite.config.ts` + `examples/scripts/build.mjs` 把每框架示例编译到 `apps/docs/public/examples/<framework>/`（hashed bundle + manifest.json + prerender.json + styles.json）。ui-next 的 examples 树结构不同（`examples/src/components/*.tsx` 单 React 源 + variants + 生成器）。

需要查明并记录：

1. build.mjs 的完整流程：输入布局 → 每框架 bundle → manifest/prerender/styles 三个 JSON 的确切 schema
2. prerender 怎么做的（Node 里 renderToString？哪些框架支持 SSR）
3. ui-next 侧需要的最小改动：examples 目录重排成 `<name>/<fw>/` 布局？还是保留现有结构、构建期映射？
4. TanStack Start 下 `public/examples` 静态资源 + client `import()` 的等价物（Next 的 webpackIgnore/turbopackIgnore 动态 import 在 Vite/TanStack 下怎么写）
5. `lib/examples-react.ts` 的 globalThis.__docsReact 机制在 ui-next 是否需要（React 示例是否也走独立 bundle）

产出：一份移植方案（哪些文件搬、哪些重写、目录怎么摆），作为实现 ticket 的输入。
