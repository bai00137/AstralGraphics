# EXPORT-01 · 2026-12-13

[文件约定](../adr/0005-export.md) · [桌面 1440 × 900](export-1440.png) · [窄屏 390 × 844](export-390.png)

## 复验方式

- pnpm check 运行格式、静态检查、单元测试与构建。tests/export.test.ts、tests/parameters.test.ts、tests/images.test.ts 分别检查公开入口、版本与数值校验、图像编码和失败分支。
- 本机使用 Node 24、Edge 和 NODE_PATH 可解析的 Playwright，分别运行 node scripts/check-render.mjs 与 node scripts/check-export.mjs。两个脚本只在执行期间打开本机测试服务，独立于 pnpm check。
- 正式 Web 入口为 /?render。桌面截图使用环形排列，640 × 640，不透明度 100%。窄屏截图使用刻度圆，640 × 400，不透明度 72%。两者种子均为 1024，PNG 选 2×。320 像素宽度另行检查了横向溢出。

## 实际文件

Edge 通过页面控件下载三种文件。输入为 640 × 400、缩放 0.65、种子 1024、不透明度 60%。2× PNG 解码为 1280 × 800，SVG 解码为 640 × 400。左上角 Alpha 均为 0。对照可见图形的外接边界，按两倍换算后各边相差不超过 3 像素。

| 生成器   | 原生 SVG 图元          | PNG / SVG 峰值 Alpha | 导入 JSON 后复导出 |
| -------- | ---------------------- | -------------------- | ------------------ |
| 同心圆   | 18 个 circle           | 153 / 153            | 通过               |
| 刻度圆   | 120 条 line            | 153 / 153            | 通过               |
| 点阵     | 729 个 circle          | 153 / 153            | 通过               |
| 环形排列 | 48 个闭合三次曲线 path | 153 / 153            | 通过               |
| HUD 线   | 24 条 polyline         | 153 / 153            | 通过               |

每次导入前先切换图形、画幅与不透明度。重新导出的 JSON 按字段相等，SVG 内容相同，PNG 在同一浏览器内逐字节相同。SVG 无嵌入位图。未在第三方矢量编辑器或其他浏览器中验收。

- 另导入 HUD 线 7 组，自定义 721 × 433、缩放 0.73、颜色 #884422、种子 4294967295、不透明度 37.5%。核对参数和描边色，确认 1×、4× PNG 尺寸。损坏文本、未来版本和超过 64 KiB 的文件均报错，原有参数未变化。
- 另以离线单文件预览导出五组默认图形，原始画幅 640 × 640、种子 1024、不透明度 100%、PNG 2×。校验两种图像的透明背景和非空内容，重新载入磁盘上的 JSON 后三类文件均逐字节复现。构建文件与样例留在本地 dist，未纳入版本管理。

## 在浏览器中调用工作区包

```ts
import { createParameterFile, encodeExport, parseParameters } from '@astral/exporters'

const params = createParameterFile('radial-array', { count: 36, step: 10 }, 1024)
const json = await encodeExport(params, 'json')
const restored = parseParameters(await json.text())
const svg = await encodeExport(restored, 'svg')
const png = await encodeExport(restored, 'png', 2)
```

返回值均为 Blob，下载由宿主发起。JSON 只还原一个生成器。PNG 与 SVG 通过图像解码和结构检查验证，不能用来还原种子或参数。
