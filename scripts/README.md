# 质量复验

从仓库根目录运行。先按[本地启动](../README.md#本地启动)安装工作区依赖，执行 `pnpm check`。浏览器脚本另需 Node 可解析的 Playwright、系统 Edge 和 Chrome。兼容性脚本还需 Playwright 配套的 WebKit 和 Firefox。以下命令将测试包安装到忽略的 dist 目录，并为引擎使用独立的用户缓存，已有匹配环境时可直接复用。

```powershell
npm install --prefix dist/qa-tools --no-save --package-lock=false playwright@1.62.1
$env:NODE_PATH = (Resolve-Path dist/qa-tools/node_modules).Path
$env:PLAYWRIGHT_BROWSERS_PATH = Join-Path $env:LOCALAPPDATA 'AstralGraphics-QA/pw-1.62.1'
node "$env:NODE_PATH/playwright/cli.js" install webkit firefox
```

| 命令                 | dist 下的报告      | 范围                                                                                                                       |
| -------------------- | ------------------ | -------------------------------------------------------------------------------------------------------------------------- |
| `pnpm qa:benchmark`  | benchmark.json     | 独立运行，逐项预热一次，记录原始毫秒数、中位数、最近秩 P95 和环境                                                          |
| `pnpm qa:matrix`     | export-matrix.json | 22 幅图版各自检查六项导出和三帧像素                                                                                        |
| `pnpm qa:compat`     | compatibility.json | Edge 生成三版工程，Edge、Chrome、WebKit、Firefox 分别导入、恢复并导出动画                                                  |
| `pnpm qa:regression` | regression.json    | 依次执行工作台、工程、时间轴、节点、流光、渲染、导出、动效、声音、预设、批量导出、PNG 预编码、密集图形、预设库与时间轴编辑 |

1.1 性能对比需要保留 1.0 离线原件 `dist/AstralGraphics-1.0.0.html` 和 `dist/linked.astralgraphics`。在 Windows 安装可由 python 导入的 psutil 后按顺序执行。

```powershell
pnpm build:offline
node scripts/benchmark.mjs --baseline-1.0
node scripts/benchmark.mjs --baseline-1.1
node scripts/benchmark.mjs
node scripts/benchmark-animation.mjs
```

1.1.1 另需原件 dist/AstralGraphics-1.1.0.html。前三次生成 benchmark-1.0.json、benchmark-1.1.json、benchmark.json。pngDialogMs 含打开对话框、设置格式和尺寸、等待预览、点击及下载。animation-benchmark.json 对照 1.0.0，每次使用新 Edge 进程，逐对交换先后顺序，先测一次带分段诊断与内存采样的样例，再测 7 对小图、各 3 对其他负载。对照两个版本每份 APNG 的完整摘要。渲染进程私有字节按 10 ms 间隔采样，可能漏过瞬时峰值，不包含 GPU 和浏览器主进程。PNG 等待时间在并发时会重叠。主线程 toBlob 计数不含 Worker 内编码。单独运行 `pnpm qa:animation` 也可重建离线文件并执行动画对照。

1.1.1 完成以上测量后运行 `node scripts/check-performance111.mjs`，校验原件与候选文件摘要、样本数、单帧全程和性能目标。任一超标时 performance111.json 记录 ISSUES。

表中每条 pnpm 命令先重建单文件 Web，再执行相应脚本。请按顺序运行，避免并发改写构建与干扰计时。浏览器脚本开始时写 RUNNING，完成时写 PASS，捕获错误时写 ISSUES 并以非零退出。构建失败时不会启动脚本，读取报告前请检查命令退出码、开始时间和 Web 文件哈希。渲染和导出对照页另用回环 Vite，独立动效和声音脚本使用保留的 v003 原型。正式版动效与声音随工作台脚本检查。

四个引擎均为必测项。Windows 上若 Firefox 在加载应用前退出，检查子进程对引擎目录的访问权限，参见[兼容性记录](../docs/qa/compat10.md)。所有引擎使用临时上下文。WebKit 在 Windows 对 file URL 使用网络拦截，其他引擎另开启离线模式。APNG 和 ZIP 序列在 Edge 中解码比较，避免依赖所有引擎都提供 ImageDecoder。

完成离线构建后，运行 `node scripts/check-touch.mjs` 检查三个窄屏视口，详见[坐标校准](../docs/qa/touch10.md)。运行 `node scripts/check-history.mjs` 前需备齐[本地历史样例](../docs/qa/history10.md)。两项分别写入 dist/touch.json 和 dist/history.json。

Windows 原生验证按[桌面说明](../apps/desktop/README.md)执行。性能比较应固定机器、电源模式、图形后端和浏览器版本。[0.9.0 本机基准](../docs/qa/v0.9.0.md)

## 桌面大文件保存

需要 Windows 交互桌面、WebView2、Playwright、Python 和 psutil。保留 1.1.1 原包与 1.1.5 解压目录。单独执行以下命令，过程中不要操作测试进程的文件对话框。

```powershell
node scripts/profile-save.mjs dist/AstralGraphics-1.1.1-win-x64/AstralGraphics.exe dist/AstralGraphics-1.1.5-win-x64/AstralGraphics.exe
```

在 dist/desktop-test-* 下为每次运行隔离配置和目标文件，留足空间。两版均重载页面，1.1.5 仅在桌面页带 #profile-save 时提供正常写入函数供测量，仍须原生对话框选路径。每次构造相同的 32 MiB 二进制样例，使用 ZIP 后缀，不包含压缩过程。先预热一对，交错三对计时，再测一对内存。dist/save115.json 记录 EXE 摘要、每次耗时和内存变化。总耗时中位数和内存增量都要低于旧版。另用 check-desktop.mjs 验证实际导出进度、中途取消、二进制分段和重载清理。

两版各用独立进程测一次对话框取消和一次读取失败。每例先在专属测试子目录创建内容固定的同名文件。旧版按原调用方式在读取整个 Blob 时注入异常，此时尚未弹窗，报告中的对话框时间为空。新版在选定原件、写入两块后注入第三块读取异常。各例均检查原件字节未变、目录无额外文件，然后在同一进程同一路径重试，核对最终摘要及目录内容。报告中每例的 retry 记录重试结果和进程号。中断样本不计入性能比较。

同一命令末尾追加 `--limit` 可单独验证 192 MiB 上限。先拒绝多 1 字节的声明，再实际保存 192 个分段并核对摘要，结果写入 dist/save115-limit.json。请额外预留磁盘和内存空间。

追加 `--idle` 可写入首块后等待 125 秒，验证再次申请被拒、会话到期、旧标识无法提交和目录清理。该检查独立写入 dist/save115-idle.json。

## 保存提交守卫故障注入

在仓库根目录执行 `pnpm build`，再用桌面构建所需的 Rust 工具链执行 `node scripts/check-commit-guard.mjs`。可沿用原有 `CARGO_TARGET_DIR` 复用编译缓存。

脚本在 dist 下建立独立副本，用单独命名的测试二进制精确运行三个用例。每轮都运行全部三项，两个故障副本分别从原始代码生成。

| 阶段              | 预期结果                                                                                                                                                                                                 |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| baseline          | 三项通过                                                                                                                                                                                                 |
| early-drop        | 在共用提交路径提前释放守卫。分段用例 blocked_commit_survives_waiter_drop 必须报 `GUARD_RELEASED_EARLY`，整包用例 small_commit_survives_waiter_drop 必须报 `SMALL_GUARD_RELEASED_EARLY`，Picking 用例通过 |
| ignore-picking-id | 保留 Picking 阶段判断并去掉标识比较。仅 stale_picking_id_is_rejected 报 `STALE_PICKING_ACCEPTED`                                                                                                         |
| restored          | 恢复原始副本，三项通过                                                                                                                                                                                   |

脚本只为 Cargo 子进程设置 `RUST_TEST_NOCAPTURE=0`，保证即使调用环境设为 1 也能按用例捕获输出。每轮核对退出码、数量和具名结果，逐个核对对应测试线程的完整 panic 消息行。编译失败、替换位置不唯一、零测试、无关失败或标记不符均会使脚本报错。运行结束后清除临时源码目录，保留 Cargo 编译缓存。四轮日志输出到控制台。
