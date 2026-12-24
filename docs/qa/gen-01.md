# GEN-01 · 2026-12-13

从工作区包直接使用，无需浏览器或 Vue。

```ts
import { catalog } from '@astral/generators'

const ticks = catalog.get('circular-scale')
if (!ticks) throw new Error('未注册刻度圆')
const geometry = ticks.run({ count: 60, majorEvery: 5, jitter: 2 }, 1024)
```

| ID                 | 名称     | 默认结果                      | 专属参数              | 预设    |
| ------------------ | -------- | ----------------------------- | --------------------- | ------- |
| concentric-circles | 同心圆   | 18 个轮廓圆                   | innerRatio 内径百分比 | dense   |
| circular-scale     | 刻度圆   | 120 条刻度                    | majorEvery 主刻度间隔 | clock   |
| dot-matrix         | 点阵     | 27 × 27 个实心圆              | gradient 渐变百分比   | uniform |
| radial-array       | 环形排列 | 48 枚闭合叶片                 | step 旋转步长（度）   | sparse  |
| hud-lines          | HUD 线   | 12 组主线和短尾，共 24 条折线 | bend 折角高度         | flat    |

把插件的 presets 中任一参数对象传给 run 即可应用预设。内径比为零时从圆心到外圆等分，保留指定数量的正半径圆。点阵渐变为 100 时省略零半径行。HUD 线默认由种子控制长度，其他四项可通过 jitter 启用随机偏移。

## 验证

- tests/generators.test.ts 检查正式目录、默认数量、各预设、单参数与组合上下界、非法参数、种子复现、JSON 序列化及按 ID 回读参数后重新生成。
- tests/circles.test.ts、tests/rows.test.ts、tests/radial.test.ts 检查间距、刻度分组、渐变、折角和叶片控制点。
- [几何约定](../adr/0003-geometry.md) 供 RENDER-01 使用。本阶段未验证像素渲染和成品文件导出，未改变正式 Web 页面。
