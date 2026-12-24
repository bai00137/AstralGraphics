# UI-03 · 离线音效验收 · 2026-12-12

[打开原型](../../prototypes/v003-motion/index.html) · [试听五种音效](motion/sound-preview.wav)

试听依次为开启、翻页、进入、返回、请求下载。文件取自 Edge 的实际合成缓冲区，每隔半秒播放一声。原型用 Web Audio 按需合成并缓存，无需下载音频。每次会话的纸张噪声略有不同。

使用可解析 Playwright 的 Node 环境和本机 Edge，运行 node scripts/check-sound.mjs 和 node scripts/check-motion.mjs。检查默认无音频上下文、偏好恢复、两个开关同步、减少动态下的翻页和进出、JSON 下载触发、静音与缺少音频 API 时的降级。浏览器脚本独立于 pnpm check。

打开第 01 图版，点击扬声器，再点击开始设计。核对以下视口并在 320 × 844 复查工作台宽度。未进行真机扬声器、耳机或跨浏览器听感验收。

| 视口       | 图录                               | 工作台                                |
| ---------- | ---------------------------------- | ------------------------------------- |
| 1440 × 900 | [图录](motion/sound-atlas1440.png) | [工作台](motion/sound-studio1440.png) |
| 390 × 844  | [图录](motion/sound-atlas390.png)  | [工作台](motion/sound-studio390.png)  |
