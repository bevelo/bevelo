# 组件 MDX 页面按框架拆分的生成方案

## Question

现有 `content/docs/components/*.mdx` 是框架无关共享页（~89 个），用 `<Example id>` + `<ComponentMeta>/<ComponentTable>/<PropsTable>` 等组件。目标形态是 ui-sdk 的 `content/docs/<framework>/components/<name>.mdx` 每框架一份。

需要决定：

1. 拆分方式：构建期从共享源生成 5 份？还是 MDX 本身就按框架目录手写/复制？（ui-sdk 是手写复制+按框架改写；ui-next 量大，可能需要生成器）
2. `<Example id>` → `<ComponentExample name="<name>/<example>" framework="<fw>">` 的映射：现有 variant id（如 `button-basic`）如何映射到 ui-sdk 的 `<name>/<example>` 命名
3. 框架差异点：installation/import 路径、回调名、framework notes——现有共享页里有没有框架分支内容需要拆开
4. 路由：`/docs/components/button` → `/docs/<fw>/components/button` 的重定向与导航（meta.json、sidebar、搜索索引）
5. 共享章节（guides/core/agents）在 ui-sdk 是"按读者框架 cookie 重建"——TanStack 下怎么做

产出：拆分方案 + 生成器设计（若需要）。
