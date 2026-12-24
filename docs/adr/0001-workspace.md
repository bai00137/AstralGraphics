# ADR 0001 · 共享引擎与多宿主

2026-12-12 已采纳。Web 优先，后续复用到 Tauri 与外部应用。采用 pnpm workspace，独立包边界允许引擎脱离编辑器运行，代价是需要维护跨包契约。

| 路径                | 职责                                               |
| ------------------- | -------------------------------------------------- |
| apps/web            | Vue 3 + Vite 浏览器入口                            |
| apps/desktop        | 未来的 Tauri 宿主                                  |
| packages/core       | 数据模型、参数和版本契约                           |
| packages/generators | 插件目录、生成算法及预设                           |
| packages/renderer   | SVG、Canvas 2D，后续 Three.js 与 GLSL，WebGPU 可选 |
| packages/editor     | 编辑状态、图层、历史、时间轴和节点                 |
| packages/ui         | 待讨论的 Vue 组件                                  |
| packages/exporters  | 能力检查和输出编码                                 |

插件声明稳定 ID、名称、参数默认值与范围、生成算法、渲染方式、格式、预设和动画能力。CORE-01 已落地数值参数、版本、预设和种子生成接口，目录仍按 ID、名称和格式查询。宿主组装各模块，底层不反向引用应用。各包目前以私有 TS 源码入口供工作区消费，尚未发布 SDK。
