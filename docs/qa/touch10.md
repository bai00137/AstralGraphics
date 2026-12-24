# 1.0.0 · Windows WebKit 窄屏触摸

## 定位

在 Windows 125% 缩放、Playwright WebKit 26.5 上，独立页面只放一个按钮。用默认定位器点击中心 (190, 667) 时，可信触摸事件的 CSS 坐标约为 (152, 533.6)，落在按钮上方。原图录的「开始设计」同样超时。

[回归脚本](../../scripts/check-touch.mjs) 先在独立空白页发送一次原生触摸，核对两个坐标轴的比例，再加载离线文件。测试按实测比例把 CSS 中心坐标换算成触摸输入坐标，同时核对实际 CSS 视口、中心命中、目标接收到的可信触摸指针事件和操作后状态。未使用鼠标或合成 DOM 事件代替触摸。应用保留原有输入逻辑。另修复图录页动效选项末字被截断的问题，允许原生选择框按内容分配宽度。

## 复验

安装 Playwright 及匹配的 WebKit，按[脚本说明](../../scripts/README.md)准备 Node 环境，在项目根目录执行以下命令。

```powershell
pnpm build:offline
node scripts/check-touch.mjs
```

每个视口使用独立上下文，开启触摸和减少动态，拦截 HTTP(S)。依次点按下一图版、上一图版、开始设计、参数、目录、HUD 线、参数，检查图版编号、画板可见性、抽屉互斥与自动收起、折角高度 34。图录、工作台、参数面板均检查水平溢出，允许 1 CSS 像素取整误差。报告为 `dist/touch.json`，原始截图为 `dist/touch-{宽度}-{atlas|studio|panel}.png`。

测试范围为 Windows WebKit 的触摸输入与窄屏布局。尚未覆盖真机 Safari、连续多指操作和人工视觉偏好验收。

## 2026-12-21 结果

离线文件 SHA-256 `fbd95190fb7c08bd3292ee353069cfdaa82d00cf9a789d6d4e96bbb0a5ee2828`。以下实际 CSS 视口按顺序各测一次，21 次应用触摸命中均通过，无页面错误或 HTTP(S) 请求。屏幕缩放与触摸坐标换算均为 1.25。

- 390 × 844 · [工作台](touch-390-studio.png)
- 360 × 640 · [图录](touch-360-atlas.png)
- 430 × 932 · [参数](touch-430-panel.png)
