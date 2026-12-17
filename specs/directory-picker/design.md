# 目录选择交互设计（v0.3 候选）

状态：已实现 v0.3.0（venom 2026-12-17 定案：弹窗只管父目录+新分支，源分支只用原生 badge——插件无法隐藏原生 field；Browse 原生 Explorer 优先、应用内浏览器兜底）。

## 问题

Modal 里选父目录现在是 chips + 手输绝对路径。期望像 Paseo 选项目那样：
下拉列表可搜索、可选已有目录，也可自定义，自定义能 Browse 浏览文件系统。

## 关键假设（需确认）

「已有的当前项目的 worktree 目录」在设计里理解为**候选父目录**，即当前项目
已有 worktree 所在的父目录集合。例如已有 worktree 在
`D:\Workspace\my-app.feature-a`、`D:\Workspace\my-app.fix-b`，候选就是
`D:\Workspace`（标注「2 个 worktree」）。选它意味着新 worktree 与已有
worktree 并排放在同一父目录下。不是把新 worktree 建进某个已有 worktree 内部。

## 交互设计（v3 定案）

外面只留一个 badge（显示当前父目录状态），点开弹窗完成全部选择：
父目录、源分支、新分支。原生源分支 badge 宿主不允许插件隐藏，仍在
badge 行；弹窗内选源分支通过 `setBaseRef` 同步它，两处一致。

```
[项目▾] [主机▾] [隔离▾] [源分支▾] [📁 目录 D:\Workspace] [Chat▾]
                                        │ 点击
┌ 指定 worktree ─────────────────────────┐
│ 父目录 [🔍 搜索目录或输入绝对路径] [Browse] │
│   ✓ D:\Workspace   当前项目 2 个 worktree │
│     默认目录       Paseo 默认位置          │
│     D:\worktrees   常用目录               │
│     D:\            项目目录的父级          │
│ 源分支 [🔍 搜索分支                    ] │
│   ✓ origin/master                       │
│     origin/develop                      │
│     master（本地）                       │
│ 新分支 [feature/user-auth（可不填）     ] │
│ 目标 D:\Workspace\my-app.feature-user-auth · 新分支不 track 源分支 │
└─────────────────────────────────────────┘
```

### 父目录

- 搜索框过滤候选；输入绝对路径出现「使用自定义目录 <路径>」项。
- 候选排序：当前项目已有 worktree 的父目录（数量降序，标注数量）、
  默认目录、常用目录、项目根目录父级；去重，选中打 ✓。
  数据来自客户端 workspaces/project 快照，纯客户端计算。
- 点选即生效并记入常用；选默认目录则隐藏新分支/预览，走原生流程。
- Browse 按钮弹出目录选择窗口（形态见下），选完回填父目录。

### 源分支

- 下拉列表：远程分支在前（`origin/master` 形式）、本地分支在后，
  搜索过滤，当前选中打 ✓。列表经 RPC 由服务端 `git for-each-ref`
  读取（refs/remotes + refs/heads），打开弹窗时拉取，失败时显示错误
  并保留原生选择不变。
- 点选调用 `setBaseRef({type:"branch", name: <exact ref>})`，原生
  badge 同步更新；intent 的 fetch 逻辑按新源分支走。
- 只列分支，不列 PR（PR checkout 模式插件本就不显示）。

### 新分支与预览

- 输入框可不填（Paseo 自动命名，文件夹按自动分支名生成）。
- 预览行：目标目录完整路径 + 不 track 提示，随父目录/新分支实时更新。

### Browse 窗口（二选一，待确认）

A. **原生 Explorer 文件夹对话框**：服务端在 daemon 机器弹系统对话框
   （Windows PowerShell FolderBrowserDialog），RPC 等结果（超时 120s，
   取消保持原选择）。弹窗在 daemon 屏幕上，iOS/macOS 远程时人不在
   Windows 前会等超时。
B. **应用内目录浏览器**：弹窗内切换为目录浏览（面包屑、进入/返回、
   只列目录、选择此目录），RPC 列目录。所有客户端一致、远程可用。
建议 A+B：原生优先，失败/超时/非 Windows 自动回退应用内。

## 不变的部分

- 显示条件：只在新建 worktree（Branch off）时出现 badge；本地/已存在/
  PR 模式不渲染、不干预。
- intent 结构、服务端 hook、fetch、无 upstream 等语义不变。
- 主题色全部走 `theme.colors`，不指定 fontFamily。

## 验证计划（交付前自测）

- UI harness 扩展：mock workspaces 快照（多 worktree 同父目录去重计数、
  无 worktree、Windows/POSIX 路径）断言候选列表与排序；mock RPC 断言
  Browse 进入/返回/选择/错误态；搜索过滤与自定义路径项。
- 服务端单测：`listDirectories` 对临时目录树、不存在路径、无权限目录、
  条目上限。
- 双主题预览更新为新 Modal 形态，交付时附上。
- 实机终验仍需 venom：真实项目 worktree 候选是否齐全、Browse 列
  Windows 盘符与目录是否正常。

## 待确认

1. 候选语义按「已有 worktree 的父目录」理解，对吗？
2. Browse 用原生 Explorer 对话框（A）、应用内浏览器（B），还是 A+B 兜底？
3. 默认选中保持现状（最近常用目录自动选中）？
