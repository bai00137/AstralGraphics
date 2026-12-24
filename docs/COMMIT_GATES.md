# 本地提交检查

只在 AstralGraphics 仓库生效。新克隆先安装依赖，检查 .githooks 和 scripts 后运行以下命令。已有自定义 hooksPath 时先处理冲突。

```powershell
git config --local core.hooksPath .githooks
git config --show-origin --get core.hooksPath
node scripts/test-commit-gates.mjs
```

## 人工与 Codex 提交

- pre-commit 检查暂存差异的空白错误，运行 pnpm check。部分暂存或有其他未跟踪文件时，使用暂存区临时副本，复用本机已安装依赖。不会 stash、代暂存或覆盖工作区。修改依赖后先自行安装到与待提交清单一致的版本。
- commit-msg 要求标题使用 type(scope): 摘要，范围可省略，支持破坏性变更标记。如 feat(editor): 增加双向翻页。保留 Git 常规合并、回退和自动压缩标题。
- 提交前复核暂存差异，逐文件或逐片段选择。Git 会提交已有暂存内容，检查通过不能证明文件归属。用户已有暂存时隔离本轮改动。不会自动推送。
- 本地客户端钩子有可绕过性，不能提供服务器端强制保护。项目约定禁止绕过。

## Codex 结束检查

以 AstralGraphics 为项目根打开 Codex。在钩子管理中审核并信任项目 UserPromptSubmit 与 Stop 两项。父目录会话不会向下加载。修改定义后需要重新审核。

UserPromptSubmit 在 Git 元数据目录记录当前会话的未提交状态。记录仅包含路径哈希、文件摘要和 Git 状态，不保存提示词或文件正文。Stop 比较变更，已有且未变化的差异不拦截。无基线时保守检查全部未提交差异。

检测到差异时，Stop 返回 block，让 Codex 继续核对、检查、精确暂存和本地提交。脚本自身不执行提交。若用户禁止提交、归属不清或检查确实无法通过，保护现场并用“提交受阻：具体原因”说明。仅在已触发续办、差异未变且明确报告阻塞时结束并提示。不能用此出口跳过正常提交。并发编辑时需人工核对归属。

检查仅覆盖 Git 可见的工作区改动。系统中断、未信任、钩子超时或客户端未加载时不保证触发。临时仓库测试模拟事件，不能代替实际客户端信任。
