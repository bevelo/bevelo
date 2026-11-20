# 非 React 框架示例的内容策略

## Question

ui-sdk 的示例是**每框架手写**的真实源码（`examples/components/<name>/<fw>/<example>.<ext>`，同名同行为）。ui-next 现有 ~89 组件的 React 源 + 生成器产出的 vue/solid/svelte/web 移植版。

对齐 ui-sdk 后，非 React 示例怎么来？

- A. 保留生成器产出的移植版作为 v1 基线（已能挂载），标注清楚，后续逐组件手写替换
- B. 一次性手写全部 ~89×4×N 示例（工作量巨大，多会话）
- C. 混合：生成版先上管线，React 侧逐组件对齐后再回填对应框架手写版

需要用户拍板。倾向 C：管线先行，内容渐进，不阻塞架构迁移。
