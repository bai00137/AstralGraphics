# AstralGraphics

用参数生成图形，用关键帧让它动起来。AstralGraphics 是一款本地运行的视觉素材编辑器，支持浏览器和 Windows 桌面。

**[在线体验 AstralGraphics](https://bai00137.github.io/AstralGraphics/)** · **[下载 Windows x64 便携包](https://github.com/bai00137/AstralGraphics/releases/download/v1.1.5/AstralGraphics-1.1.5-win-x64.zip)** · **[下载离线网页版](https://github.com/bai00137/AstralGraphics/releases/download/v1.1.5/AstralGraphics-1.1.5.html)** · [1.1.5 正式版说明](https://github.com/bai00137/AstralGraphics/releases/tag/v1.1.5)

- **在线体验**　打开网页，点击「开始设计」即可使用。在线版和离线版的恢复副本各自独立，切换版本前请先保存 `.astralgraphics` 工程。
- **Windows**　完整解压 ZIP，让 `WebView2Loader.dll` 与 `AstralGraphics.exe` 保持同级，双击 EXE 启动。便携包未签名，需要 WebView2 运行时。
- **离线网页**　下载 HTML 后用浏览器打开即可。移动或替换文件前，请先保存工程。

[SHA-256 校验清单](https://github.com/bai00137/AstralGraphics/releases/download/v1.1.5/AstralGraphics-1.1.5-SHA256.txt) · [使用指南](docs/GUIDE.md) · [Windows 构建](apps/desktop/README.md) · [更新记录](CHANGELOG.md) · [版本验收](docs/qa/v1.1.5.md)

![AstralGraphics 工作台与预设库](docs/qa/library11.png)

## 可以做什么

- **设计图形**　从 22 种生成器、88 套内置预设开始，调整种子、颜色与几何参数，叠加图层，保存自己的预设。
- **制作动画**　在时间轴上设置关键帧和缓动，用参数节点让不同图层同步变化。
- **导出素材**　生成 SVG、透明 PNG、APNG、PNG 序列或 JSON，也可以一次打包多种尺寸。
- **跨端编辑**　用 `.astralgraphics` 文件在浏览器和 Windows 之间交换作品。本机恢复副本和个人预设分别存储。

[二维图形图录](docs/qa/atlas03-gallery.png) · [空间与光影](docs/qa/atlas04.png) · [预设示例](docs/qa/presets-gallery.png) · [参数节点](docs/qa/nodes07.png)

## 本地启动

准备 Node.js 24 和 pnpm 12.4.2。在仓库根目录运行以下命令，首次安装需要联网或完整缓存。

```sh
pnpm install --frozen-lockfile
pnpm dev
```

打开终端显示的地址，点击「开始设计」，从「预设」选择构图。试着拖动半径手柄，再点「导出」保存 SVG。要继续编辑，请用「保存」保留完整工程。

| 目标            | 命令                 | 结果                                                                 |
| --------------- | -------------------- | -------------------------------------------------------------------- |
| 离线使用        | `pnpm build:offline` | 用浏览器打开 `dist/web-01.html`                                      |
| 构建 Web 版     | `pnpm build`         | 输出到 `apps/web/dist/`                                              |
| 构建 Windows 版 | `pnpm build:desktop` | 需先配置 [Rust 和 Windows 构建工具](apps/desktop/README.md#源码构建) |
| 检查代码        | `pnpm check`         | 检查格式、Lint、类型，运行单元测试和 Web 构建                        |

## 继续探索

- [制作两秒循环动画](docs/GUIDE.md#时间轴与动画导出) · [连接图层参数](docs/GUIDE.md#参数节点) · [批量导出](docs/GUIDE.md#一次导出多个规格)
- [自动保存与恢复](docs/GUIDE.md#自动保存与恢复) · [工程兼容策略](docs/adr/0015-stable-format.md) · [测试与性能复验](scripts/README.md)

## 项目结构

| 目录                   | 内容                                   |
| ---------------------- | -------------------------------------- |
| `apps/web`             | Vue 工作台和图录                       |
| `apps/desktop`         | Tauri 桌面应用和原生文件操作           |
| `packages/`            | 图形生成器、渲染、编辑和导出等共享模块 |
| `tests/`、`scripts/`   | 自动化测试、构建和验收脚本             |
| `docs/`、`prototypes/` | 使用指南、架构决策、验收记录和设计原型 |

公开仓库从 1.1.5 的源码快照开始。文档中较早的提交编号和 `checkpoint/*` 标签来自本地开发历史。

## 项目导航

- [当前状态](PROGRESS.md) · [任务板](TASKS.md) · [里程碑](ROADMAP.md)
- [产品需求](PRD.md) · [架构决策](docs/adr/0001-workspace.md) · [术语](GLOSSARY.md)
- [协作与回滚](AGENTS.md) · [变更记录](CHANGELOG.md) · [基线验收](docs/qa/v0.0.1.md)

## 提交管理

[本地 Git 与 Codex 提交检查](docs/COMMIT_GATES.md)
