# AstralGraphics Windows 桌面版

## 使用便携包

解压整个 Windows x64 ZIP 到可写目录。让 `AstralGraphics.exe` 与 `WebView2Loader.dll` 保持同级，双击 EXE。此本地包未签名，需要系统已有 WebView2 运行时。运行时无需 Node.js、Rust 或本地开发服务器。

- 「保存」及 Ctrl+S 每次弹出「另存为」。打开完整工程需确认替换全部图版。打开图版或参数 JSON 只影响当前图版。取消对话框会保留编辑。
- 「我的预设」通过独立文件对话框交换 .agpreset，限制 64 KiB。多规格导出只需另存一个 ZIP，包内使用面板填入的名称。
- 「导出」支持图版 JSON、单层参数 JSON、SVG、PNG、PNG 序列 ZIP 和 APNG。选择与格式相符的文件后缀。工程限 4 MiB，导出 JSON 限 1 MiB，其余格式的桌面写入上限为 192 MiB，动画还受编辑器预算限制。
- 超过 1 MiB 的文件先选择目标，再分段传输。可在写入过程中取消，最后同步和替换时会禁用取消。请在目标目录预留完整新文件的空间。正常取消、重载或失败时清理临时文件，强制终止或断电可能留下临时文件。
- 本机恢复和个人预设依赖 WebView2 配置。默认尝试 `%LOCALAPPDATA%\com.astralgraphics.studio`，创建失败时使用 EXE 同目录的 `AstralGraphics.WebView2`。显式指定的绝对路径 `WEBVIEW2_USER_DATA_FOLDER` 优先。若启动报错，检查运行时和目录写权限。
- 移动、清理应用目录或跨端使用前，保存独立的 `.astralgraphics` 文件。浏览器与桌面版各自保留恢复副本，个人预设不随工程转移。

## 源码构建

在 Windows x64 准备 Node.js 24、pnpm、Rust 与目标匹配的链接器和资源编译器。本次使用 x86_64-pc-windows-gnu、MinGW-w64 GCC 和 windres。本机将 MinGW 的 bin 置于 Rust 的 bin 之前，避免 windres 调用 GCC 时加载不匹配的运行库。若 GNU 工具无法处理含空格的工具目录，使用其短路径或无空格目录。首次安装与 Cargo 解析需要联网或完整缓存。在仓库根目录执行以下命令。

```powershell
pnpm install --frozen-lockfile
pnpm check
cargo fmt --manifest-path apps/desktop/src-tauri/Cargo.toml -- --check
pnpm test:desktop
pnpm build:desktop
```

两个桌面脚本均先构建 Web，再按 Cargo.lock 使用 release 配置。默认输出目录为 `apps/desktop/src-tauri/target/release`。设置了 `CARGO_TARGET_DIR` 时改用其下的 `release`。本机缓存完备后可设 `$env:CARGO_NET_OFFLINE = 'true'` 复验。打包只取上述 EXE 和 DLL，勿带入运行产生的配置目录。

## 端到端复验

需要可交互的 Windows 桌面、WebView2、Node 可加载的 Playwright 和 PATH 中的 Python 3（python.exe，仅用标准库）。可通过 NODE_PATH 指向已有的 Playwright。以下命令接受实际 EXE 路径。

```powershell
node scripts/check-desktop.mjs dist/AstralGraphics-1.1.5-win-x64/AstralGraphics.exe
```

双向验证预设时，先运行 `node scripts/check-preset-library.mjs`，再给上面的桌面命令追加 `dist/web11.agpreset` 参数。最后将桌面命令输出的测试目录下的「同心圆.agpreset」路径传给预设脚本，验证原生文件在 Web 导入并另存后仍逐字节一致。

复验 1.1.5 大文件保存时使用 [32 MiB 对照脚本](../../scripts/README.md#桌面大文件保存)。旧的传输诊断可在命令末尾加 `--profile-ipc`。分别用 0、4、32 MiB 的二进制数据调用保存命令，省略建议文件名，让原生端在收到数据后立即返回校验错误。每档预热一次、测五次，记录 Blob 读取和 IPC 往返到测试目录 ipc.json，不含对话框与磁盘写入。

首个进程还会在 1 MiB 边界通过原生整包保存取消一次，再重试并核对文件字节。守卫和过期会话的[故障注入](../../scripts/README.md#保存提交守卫故障注入)另在临时源码副本执行。

测试启动三个连续的应用进程，复用独立的 `dist/desktop-test-*` 临时配置，通过回环调试端口连接 WebView2，并按进程号和可执行文件路径操作原生文件对话框。测试期间请留出对话框。第二个进程验证版本 3 恢复和版本 4 保存、打开及另存，第三个进程核对仅自动保存的帧率变化与固定步长。生成的工程、导出和截图留在该测试目录。[设计取舍](../../docs/adr/0013-desktop.md) · [0.9.0 原生验收](../../docs/qa/v0.9.0.md) · [1.1.5 发布验收](../../docs/qa/v1.1.5.md)
