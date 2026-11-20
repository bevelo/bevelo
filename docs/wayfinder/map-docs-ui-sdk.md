# Wayfinder map: docs 全量对齐 ui-sdk 架构

## Destination

`apps/docs-tanstack` 的文档站实现形式与 `/Users/milo/work/ui-sdk-repo/apps/docs` 一致：每框架独立组件页、每框架真实示例源码、示例预编译为独立 bundle + 预渲染 HTML + 懒加载、按示例加载样式。示例"不生效/渲染不正常"的问题在新管线下消除。

## Notes

- 参照实现：`/Users/milo/work/ui-sdk-repo`（Next.js + Fumadocs）。ui-next 保留 TanStack Start + React，不换框架——对齐的是**信息架构与示例管线**，不是照抄 Next.js。
- 关键参照文件：
  - `ui-sdk-repo/apps/docs/components/component-example.tsx`（服务端组件：查 manifest → 渲染 preview+code figure）
  - `ui-sdk-repo/apps/docs/components/example-preview.tsx`（客户端：IntersectionObserver 懒加载、prerendered HTML 占位、按框架 mount）
  - `ui-sdk-repo/apps/docs/lib/example-modules.ts`、`example-sources.ts`（manifest/prerender/styles 查找）
  - `ui-sdk-repo/examples/vite.config.ts` + `examples/scripts/build.mjs`（各框架示例编译管线）
  - `ui-sdk-repo/contributing/docs-site.md`（完整架构说明）
- ui-next 现状：`content/docs/components/*.mdx` 共享页 + `<Example id>` → `FrameworkTabs`；示例源在 `examples/src/components/*.tsx`（单 React 源 + 生成器产出其他框架移植版）。
- 工作区大量未提交改动是 DnD 修复的既有成果，与本 map 无关。

## Decisions so far

（暂无）

## Not yet specified

- 非 React 框架示例的内容策略：现有生成器移植版作为 v1 基线逐步手写替换，还是一次性手写？（工作量差两个数量级，倾向基线+渐进）
- 共享 guides/core 章节的框架切换机制（ui-sdk 用 cookie + `/for/<framework>` 重写；TanStack 下的等价物）
- API 表格组件（ui-next 的 PropsTable 等）与 ui-sdk TypeTable/StateTable 的对齐程度
- llms.txt / `/md/` markdown 导出在新结构下的形态
- 旧 `/docs/components/<name>` URL 的重定向策略

## Out of scope

- 把 docs app 从 TanStack Start 换成 Next.js（用户要的是实现形式对齐，不是框架迁移）
- ui-sdk 组件库本身的行为/primitive 体系（那是另一个 repo 的事）
