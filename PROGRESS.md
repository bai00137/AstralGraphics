# 项目状态

2026-12-23 · 当前版本 **1.1.5** · `checkpoint/v018` · [整包保存与会话标识验收](docs/qa/v1.1.5.md) · [统一提交](docs/adr/0021-whole-file-commit.md)

2026-12-23 · **1.1.4** · `checkpoint/v017` · [故障注入与锁定文件复验](docs/qa/v1.1.4.md) · [提交守卫](docs/adr/0020-pending-commit.md)

2026-12-23 · **1.1.3** · `checkpoint/v016` · [保存互斥与中断复验](docs/qa/v1.1.3.md) · [提交阶段约定](docs/adr/0019-save-commit.md)

2026-12-23 · **1.1.2** · `checkpoint/v015` · [桌面性能及发布验收](docs/qa/v1.1.2.md) · [分段原子保存](docs/adr/0018-desktop-transfer.md)

2026-12-22 · **1.1.1** · `checkpoint/v014` · [性能与发布验收](docs/qa/v1.1.1.md) · [编码调度](docs/adr/0017-png-workers.md)

2026-12-22 · **1.1.0** · `checkpoint/v013` · [性能与功能验收](docs/qa/v1.1.0.md) · [动画与预设约定](docs/adr/0016-export-and-presets.md)

2026-12-21 · **1.0.0** · `checkpoint/v012` · [发布验收](docs/qa/v1.0.0.md) · [稳定格式](docs/adr/0015-stable-format.md)

2026-12-19 · **0.10.0** · `checkpoint/v011` · [时间轴与工程格式验收](docs/qa/v0.10.0.md)。已集成 REVIEW-01。DESKTOP-010 已补建 Windows x64 便携包并通过版本 4 原生读写和跨进程恢复回归。下一阶段 1.0.0 复查兼容性阻塞项，核对稳定格式和用户文档。

2026-12-18 · **0.9.0** · `checkpoint/v010` · [性能、导出与兼容性验收](docs/qa/v0.9.0.md)。

2026-12-18 · **0.8.0** · `checkpoint/v009` · [Windows 桌面验收](docs/qa/v0.8.0.md)。

2026-12-17 · **0.7.0** · `checkpoint/v008` · [参数节点与工程往返验收](docs/qa/v0.7.0.md)。

2026-12-16 · **0.6.0** · `checkpoint/v007` · [时间轴与动画验收](docs/qa/v0.6.0.md)。

2026-12-16 · **0.5.0** · `checkpoint/v006` · [工程保存与恢复验收](docs/qa/v0.5.0.md)。

2026-12-16 · **0.4.0** · `checkpoint/v005` · [空间与光影验收](docs/qa/v0.4.0.md)。22 种工具、88 套预设。

DOMAIN-01 · 已完成[领域语义对齐](docs/qa/domain-01.md)并经人工确认集成至本地 main（未发布新版本）。

2026-12-14 · **0.3.0** · `checkpoint/v004` · [阶段验收](docs/qa/v0.3.0.md)

2026-12-13 · 0.2.0 · `checkpoint/v003` · [阶段验收](docs/qa/v0.2.0.md)

2026-12-13 · 0.1.0 · `checkpoint/v002` · [阶段验收](docs/qa/v0.1.0.md)

2026-12-12 · 工程基线 0.0.1 · `checkpoint/v001` · [基线验收](docs/qa/v0.0.1.md)

最新原型 v003 · 基于 prototype/v003-motion 增加 [UI-03 音效](docs/qa/sound.md) · [动效与翻页](docs/design/MOTION.md) · [验收](docs/qa/motion.md)

独立预览 v002 · prototype/v002-studio · [设计说明](docs/design/UI_DESIGN.md) · [原型验收](docs/qa/studio.md)

UI-01、UI-02 的设计与交互取舍已记录在 [ADR 0002](docs/adr/0002-atlas-interaction.md)，待用户视觉评审。[CORE-01](docs/qa/core-01.md) 已完成数值参数和种子协议。[GEN-01](docs/qa/gen-01.md) 已注册五个可直接调用的生成器。[RENDER-01](docs/qa/render-01.md) 已接入 SVG 和 Canvas。

[EXPORT-01](docs/qa/export-01.md) 已提供单生成器参数交换和图像导出。[WEB-01](docs/qa/web-01.md) 已将动态图录和工作台接入正式引擎。运行 `pnpm build:offline` 后直接打开 `dist/web-01.html`。保留 `/?render` 和 v003 原型供对照。

0.3.0 已集成到本地 main。[18 种二维工具](docs/qa/atlas03-gallery.png) 和 72 套内置预设已通过[逐项核对](docs/qa/generators-03.md)，保留[首批 20 套预设](docs/qa/presets-02.md)。视觉偏好、听感和真机触摸待人工评审。按[路线](ROADMAP.md)，0.4.0 已加入三维投影与 Shader，0.5.0 已加入工程自动恢复。

DEV-01 · [提交检查](docs/COMMIT_GATES.md) 已纳入本地仓库。Codex 两项钩子需在项目会话中审核信任。
