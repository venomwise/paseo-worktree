# Venom Worktree（Paseo 插件原型）

把 venom 的 `git-worktree` skill 语义嵌进 Paseo 原生 New workspace 流程：

- 只在新建 worktree（Branch off）时显示一个目录 badge，点开 Modal 选择父目录；本地目录/已存在 worktree/PR checkout 时不显示、不干预。文件夹名自动生成：默认就是分支名 `{branch}`，分支里的 `/`、空格等会变成 `-`。
  例：父目录 `D:\worktrees` + 仓库 `my-app` + 新分支 `feature/user-auth`
  → `D:\worktrees\feature-user-auth`
- 源分支仍用 Paseo 原生 Branch off 选择（建议选 `origin/main` 这类远程分支）；新分支在 Modal 里填写，可不填（Paseo 自动命名，文件夹名按自动分支名生成）。
- 创建前默认 fetch 源远程分支（可在插件 settings 里关 `fetchRemote`，界面上没有开关）；目标目录已存在、新分支已存在、源分支不存在都会直接报错，不会重置已有分支。
- 创建后验证新分支没有 upstream；如果 Git/Paseo 配置让它带上了，会先 unset 再放行，验证不过就中止创建。首次推送仍由你自己执行 `git push -u origin <new-branch>`。
- 常用父目录按 daemon host 分别保存：Windows daemon 和 macOS daemon 各记各的，iOS 只是客户端，看到的是当前连接的那个 daemon 的父目录。

## 状态

原型，已用 `@getpaseo/plugin@0.20.2` 类型做过 typecheck，核心 hook 逻辑有自动化测试（临时 Git 仓库 + bare remote）。
2026-12-16 已在 Windows daemon 上安装，v0.1.0 的界面有 bug：宿主 Toggle/Combobox 在 New workspace 里渲染成带箭头的行、看不到开关状态，父目录常用列表为空时 Combobox 无项可选、手动输入藏在搜索框里。v0.1.1 改为插件自己的文本输入框（父目录手动输入绝对路径、常用目录点选填入）和可点选的开/关行，实机确认能用但太占地方；v0.1.2 压紧布局：开关改一行小胶囊、父目录与新分支输入框并排、说明压成一行；v0.1.3 砍掉 fetch 界面开关，并把目录开关与目录选择整合：选「默认目录」chip 或清空父目录输入框走原生流程，选常用目录或输入路径即指定目录模式；v0.1.4 接入宿主主题 `theme.colors`（chip/输入框/说明/报错颜色全部跟随用户主题，不指定 fontFamily 跟随宿主字体）；v0.1.5 补齐新分支输入框的主题色（v0.1.4 漏了它，两个输入框现共用同一套主题样式），v0.1.6 新增客户端组件自验证（mock 宿主渲染真实组件，模拟点选/输入并断言 intent 与主题色）；实机发现桌面端插件项嵌在原生 badge 行、自定义表单拥挤截断，且本地/已存在 worktree 模式不应显示。v0.2.0 改为单个宿主 Action badge + Modal 表单，只在新建 worktree 时显示（本地/已存在/PR 时渲染为空且不强制 isolation），新分支改可选；v0.2.1 服务端对非 Branch-off 意图改为忽略不拦截。v0.3.0 Modal 父目录改为候选列表（已有 worktree 父目录分组计数/默认/常用/项目父级）+ 搜索/自定义路径 + Browse（原生对话框优先、应用内浏览器兜底），源分支只用原生 badge。v0.3.1 Browse 防重复点击（打开中禁用）、Windows 原生对话框改 TopMost owner 防被 Paseo 窗口遮挡、应用内浏览器列出 junction/符号链接目录。待实机复测。
workspace metadata 到 worktree hook 的传递路径仍待实机验证；服务端用一次性 pending intent 按新分支名匹配，10 分钟过期。

## 安装前注意

Paseo 插件是受信任的非沙箱代码：服务端能以 daemon 用户身份读写文件、跑进程。只在你自己的 daemon 上安装。

如果 Windows 和 macOS 上都跑着 daemon，需要在两边各装一份；只在一台跑 daemon、其他设备只是客户端的话，装那一台就够。

## 本地验证

```bash
npm install
npm run typecheck
npm test        # 服务端 hook 真实 Git 测试 + 客户端组件 mock 宿主渲染测试
npm run test:ui # 只跑客户端组件测试（点选/输入/intent/主题色断言）
```

## 更新迭代

源码用 Git 管理，`node_modules/` 不入库。目录安装的插件直接从源目录加载，更新流程是：

```bash
git pull            # 或直接改代码
npm install         # 依赖变了才需要
npm run typecheck
npm test
git add -A && git commit -m "..."
paseo plugin reload venom-worktree
```

改坏了就 `git log` 找上一个好版本 `git revert` 或 checkout 回去，再 reload。版本号在 `package.json`，发版打 tag，如 `v0.1.0`。

## 已知限制

- 只支持 Branch off 新建分支；本地目录、已存在 worktree、checkout 已有分支/PR 时插件自动隐藏走原生流程（checkout 已有分支与 Branch off 在插件侧不可区分，仍会显示 badge，选默认目录即可）。
- 父目录候选来自当前项目已有 worktree 的父目录、默认目录、常用目录与项目根目录父级，可搜索、可输入绝对路径，也可 Browse 弹 daemon 机器的系统文件夹对话框（远程客户端看不到时会等超时，失败自动回退应用内目录浏览器）。原生源分支 badge 插件无法隐藏，源分支仍在外面选。
- 文件夹名模板目前固定为 `{branch}`（旧默认 `{repo}.{branch}` 会自动迁移），改模板要改 settings 里的 `folderTemplate`。
- fetch 失败会中止创建（可在插件 settings 里关 `fetchRemote` 后重试）。
