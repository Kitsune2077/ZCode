# Fork 维护手册（上游同步与本地定制）

本文档面向维护本 fork 的人（含 AI agent）：说明上游 ZCode 的更新如何合入、本地定制散落在哪些
地方、以及新增定制时应当遵守什么纪律。

- 上游：`zai-org/ZCode`（同步 workflow 里临时 remote `upstream`；`origin/upstream-mirror` 分支
  始终镜像其 `main`），约每周推一次 squash 快照（`chore: sync ZCode source`）。
- 本 fork：`Kitsune2077/ZCode`（remote `origin`），私有 Gitea 为镜像推送目标（remote `gitea`）。

## 为什么用 merge 而不是补丁

曾考虑把本地改动做成 `.patch` 打补丁，结论是**不改**，原因：

- 补丁用「上下文行原样匹配」判定能否应用，没有三方基线；上游只要改动了相邻行就整体 reject，
  而 `git merge` 能自动判断「上游改了我没改 → 取上游」。
- 上游快照里存在文件搬迁（`WorkspaceSidebarFooter` 系列 → `project-sidebar/`）与删除
  （`scripts/prepare-prebuilds.mjs`）。这类变更下补丁只会直接失败，merge 能自动处理。
- 本 fork 的差异以**新增文件为主**（见下方统计），这部分补丁没有任何收益，只会增加维护面。

补丁只适合一次性、版本钉死、单文件的小改动，不作为主定制机制。

## 当前定制规模（随上游推进而变化，用命令重新统计）

```bash
git fetch origin && git diff --name-status origin/upstream-mirror main   # 完整定制差异
```

最近一次统计（4.0.0 合并后，含 2026-12-01 的收尾修正）：**235 个文件有差异，其中 119 个是纯新增
文件（永不冲突），116 个就地改写上游文件，就地改写总删除量约 366 行，删除 ≥20 行的
「重度改写」仅 4 个。**

历史上四次上游合并的冲突数：**14 → 13 → 1 → 35**。4.0.0 的 35 处里 29 处是 Office 文档插件
（四个插件目录整体取上游，与上游逐字节一致），其余 6 处为 PowerShell 发现、便携数据根、
cmd 显示名、Provider 模板选择器、exec 测试与 third-party inventory 的固定冲突点。

## 上游同步的四条机制

### 0. Gitea 追随 GitHub fork（镜像源回退链拉取）+ main-sicc 自动同步（Gitea 侧合并）

分工是单向的：**上游 → GitHub fork（合并）→ Gitea main（快进跟随）→ main-sicc（merge main）**。

Gitea 不做上游合并——两个远端各自合并会产生两个内容相同但提交不同的 `main`，之后互相推送
必然非快进，等于自己制造冲突。

- **GitHub → Gitea**（`.gitea/workflows/mirror-from-github.yml`，每周一/三/五 12:30 +
  手动触发）：按 **SOURCE_MIRRORS 回退链**依次尝试拉取 GitHub main——gh 系加速代理
  （gh-proxy / ghproxy.net / ghfast.top / moeyy，前缀拼接形态）→ gitclone.com 整仓镜像
  → github.com 直连兜底；任一成功即用，全部失败运行变红。
  - 背景：Gitea runner 在国内网络环境，github.com 直连会间歇性 DNS 失败/超时
    （2026-11-04 实测 `Could not resolve host`），直连只作 DNS 恢复后的兜底；
  - 镜像源可用性随时间变化，直接改 workflow 里的 `SOURCE_MIRRORS` 列表增删即可；
  - 每次尝试带 `http.lowSpeedLimit/lowSpeedTime` 快速失败配置，死源不会拖满 job；
  - 非快进（Gitea main 与 fork main 分叉）时不强推，开/追加 issue 列出两侧独有提交。
- **main-sicc 自动同步**（`.gitea/workflows/sync-main-sicc.yml`，跑在 Gitea runner 上）：
  触发 = Gitea 的 `main` 每次 push（手动推送链路）**+ 每周一/三/五 13:00 schedule 兜底**。
  schedule 不可省：mirror 用**内置任务令牌**快进 `main`，这类 push 出于防递归语义
  **不会触发其它工作流的 `on:push`**（2026-12-07 实测 main-sicc 因此静默停更 20 天，
  Gitea 构建一直出 3.18.2 而上游已是 4.0.0）——`on:push` 只覆盖人工推送链路，
  mirror 快进链路只能靠 schedule 在 mirror（12:30）完成后主动补一次。
  工作内容：把 `main` merge 进 `main-sicc` 并推送。全程只访问 Gitea 自身（origin），零外网依赖。
  - 冲突时 abort、运行变红并列出冲突文件，人工按私有定制取舍解决后重跑
    （new-api.mysicc.cc / iam OAuth 域与上游改动的交叉点仍需按既有 merge 语义取舍）；
    **冲突交人工是刻意设计**：blind 自动取舍（`-X ours/theirs`）会静默选错私有定制语义；
  - 已同步（main 是 main-sicc 祖先）时跳过；
  - **构建接力不在本工作流做**：内置令牌不能跨工作流触发——`on:push` 防递归、
    workflow dispatch API 用任务令牌实测 **403**（2026-12-07 run 88，曾尝试合并后
    dispatch 构建并轮询验证，红跑暴露后撤除）。接力交给 `build-desktop-win.yml`
    的**周一/三/五 13:40 schedule**（mirror 12:30 → sync 13:00 → build 13:40 错峰）；
    schedule 构建由其 gate 门禁保证「main-sicc 相对最近一次成功构建有新提交才真正
    构建」，并按 `v<package.json 版本>` 自动发布/更新 Release（含修正 Release 名称）。
    接力窗口之外需要立刻出包时手动 dispatch `build-desktop-win.yml` 即可；
  - 曾评估"GitHub Actions 推送 Gitea"的反向方案，因 **Gitea 服务器只有 IPv6 且可达性
    差**（GitHub runner 无法连接）而否决。
- **凭据**：Gitea 侧用内置任务令牌（`secrets.GITEA_TOKEN`，权限由 workflow 的
  `permissions:` 决定，需 `contents: write`）。注意 Gitea 的**密钥命名禁止以
  `GITEA_` / `GITHUB_` 开头**（保留给内置令牌），自定义密钥要换名字。

为什么不直接用 Gitea 的 pull mirror：镜像只能在**创建仓库时**设定、且镜像仓库**只读**
（push 会被拒 `mirror repository is read-only`），无法套在现有仓库上。这个 workflow 用
`fetch + ff-only` 达到同样效果，同时保留仓库可写。

> 若仓库开了"main 需 PR 才能推送"的分支保护，Actions 的推送会被拒；此时需要给
> `gitea-actions[bot]` 加白名单，或改用 PR 方式合并。

### 1. 定时同步 workflow（`.github/workflows/upstream-sync.yml`）

每周一 06:00 UTC 自动运行，也可手动触发（Actions → Upstream sync → Run workflow）：

- 把 `upstream-mirror` 分支同步到上游 HEAD；
- 试合并 `upstream/main` 进 `main`：
  - **干净合并** → 先在合并结果上执行 **typecheck / lint / 全量单测**（就在本 workflow
    运行内，步骤与 unit-tests.yml 同一套门槛），**全绿才**推 `upstream/sync` 分支并
    创建/更新 PR（带上游提交清单）；CI 失败则不开 PR、运行**变红**，日志即失败原因；
  - **有冲突** → 不开 PR：把冲突文件与手工命令写进**运行摘要**，让这次运行**变红**，并创建或追加
    issue「上游同步需要手工解决冲突」（Issues 已开启，issue 是主要通知渠道；摘要与红运行是兜底）。
- CI 在 sync workflow 运行内完成，**合并前不需要本地跑测试**；人工只需确认定制域
  （NewAPI、便携数据目录、Lark CLI、PowerShell 7、composer 速率指标）未受影响。
- 版本号有变化时（如 3.17.1 → 3.17.2），PR 会自动附上**官方更新日志**：
  `scripts/ci/official-release-notes.mjs` 从官方 update manifest（zcode.z.ai，与桌面
  autoUpdater 的官方说明回退同源）取该版本的说明，官方 GitHub Release 作兜底；两处
  都没有（纯源码同步 / 说明未发布）则省略该节。
- PR 的 Checks 区不会有 unit-tests 运行：unit-tests.yml 已移除 `pull_request` 触发——
  机器人开的 PR 触发该事件会被 GitHub 标为 "Awaiting approval" 审批门（每个新 PR
  都要点一次 Approve，纯噪声）；若将来出现人工开的 PR，再评估恢复该触发器。

> 取上游时**不要**加 `--tags`：本 fork 存在与上游同名但指向不同提交的本地 tag，git 会以
> `would clobber existing tag` 拒绝并让 fetch 整体失败（workflow 首跑就踩过）。

### 2. `upstream-mirror` 分支（machine-owned）

本 fork 上的一条只读镜像分支，永远等于上游 `main`。用途：

```bash
git fetch fork && git log --oneline fork/upstream-mirror..main    # 我们比上游多做了什么
git diff --stat fork/upstream-mirror main                        # 定制差异总览
```

不要在其上提交——每次同步会被强制覆盖。

### 3. `git rerere`（复用冲突解决结果）

仓库无法提交 git 配置，**每个克隆需要执行一次**：

```bash
git config rerere.enabled true
git config --get rerere.enabled      # 应输出 true
```

它会记录冲突的解决结果，下次遇到相同冲突自动重放。对追加型清单文件（`test-ids.ts`、
`architecture-policy.yaml`、`package.json` 的脚本区、`channels.ts`/`platform.ts` 的类型导入）
特别有效——这类冲突在历次合并中反复出现且解法固定。

`git rerere status` 查看已记录状态；如果发现自动重放的内容不对，用 `git rerere forget <file>`
清掉该文件的记录。

### 4. 定制点清单（下表）

## 定制域与就地改写点

统计口径：`git diff --numstat origin/upstream-mirror main` 中「有删除行」的文件（真正改动了上游逻辑）。

| 定制域                       | 就地改写                                                                                                                                                                                       | 形态与风险                                                                                   |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| NewAPI 自建网关接入          | 少量插入点（`test-ids`、`channels`/`platform` 类型导入、`SettingsPage`、`WorkspaceSidebarFooter`、`node.ts`）                                                                                  | 主体 17 个新文件；插入点都是「追加一行」，冲突好解                                           |
| 便携数据目录 / data 目录约定 | `desktopDataBaseDirBootstrap.ts`、`desktopChromiumHardwareAccelerationBootstrap.ts`（各 <10 行删除）                                                                                           | 主体是新增 `desktopPortableHome.ts`（纯新增）；插入点在启动早期链路，改这里要重跑验收场景    |
| 外部会话导入 / 会话迁移      | `useClaudeSessionMigration.ts`（-81）、`skillSyncService.ts`（-70）、`persistImportedClaudeTask.ts`（-25）                                                                                     | **风险最高**：这三个是上游函数体就地改造；上游若重写这些流程会正面冲突                       |
| 自动更新 / 更新源            | `autoUpdater.ts`（-8 +178）、`manifestUpdateProvider.ts`、`electron-builder.config.js`                                                                                                         | 以新增 provider 文件为主，`autoUpdater.ts` 的改动集中在一个 decide 分支                      |
| composer 速率指标            | `V4ComposerToolbar.tsx`、`UsageStatsSection.tsx`、`usage-stats.ts`（各 1~3 行删除）                                                                                                            | 新增 `V4ComposerUsageStats.tsx` + `usageStatusBarModel.ts`；插入点很小                       |
| PowerShell 7 集成终端        | `cwd-capture.ts`（-4）、`bash-shell-snapshot.ts`、`guarded/command.ts`、`integratedTerminalShells.ts`                                                                                          | 上游若重写 shell 探测链路会冲突；改完要跑 `systemService` / `exec` 相关测试                  |
| 模型 Provider 定制           | `ProviderTemplatePicker.tsx`（-62）、`ProviderCardSections.tsx`（-12）                                                                                                                         | 与 NewAPI 联动，上游改 provider 卡片时需手工合                                               |
| 侧栏 / 设置页插入点          | `WorkspaceSidebarFooter.tsx`（-7）、`WorkspaceSidebarFooterUsageSummary.tsx`（-26）、`SettingsPage.tsx`（-1）、`WelcomeScreen.tsx`（-1）、`settingsPageConfig.ts`（-6）                        | 上游频繁重构这两块（如 `project-sidebar/` 搬迁）；原则：**取上游结构，再把我们的插入点加回** |
| Lark CLI 插件                | 无就地改写（纯新增目录 + 构建脚本登记）                                                                                                                                                        | 零冲突风险，可作为「新增优先」的样板                                                         |
| 构建 / CI / 工程策略         | `package.json`（版本 + `verify:pre-push`）、`.husky/pre-push`、`.gitattributes`、`.oxfmtrc.json`、`scripts/dev-desktop-env.mjs`、`scripts/spawn-command.mjs`、`scripts/mise-toolchain-env.mjs` | 版本号与 `verify:pre-push` 每次都会冲突，解法固定（取上游版本号；pre-push 保留「不跑单测」） |
| 架构门禁豁免                 | `architecture-policy.yaml`                                                                                                                                                                     | 纯追加清单，两侧都保留即可（rerere 最擅长的场景）                                            |
| 其它零星                     | `localUsageEvidence.ts`、`zcodeAgentProcessManager.ts`、i18n 词条、若干测试文件                                                                                                                | 多为小规模适配                                                                               |

> 重新生成完整清单（含新增文件）：
> `git diff --numstat origin/upstream-mirror main` — 第三列即路径，第二列为 0 的是纯新增。

## 例行合并流程

1. `git fetch origin --tags` 看上游新快照；
2. 优先等定时 workflow 的 PR（无冲突），或按 issue 提示手工处理；
3. 手工合并时：

   ```bash
   git fetch upstream main      # 或 fetch origin/upstream-mirror
   git merge upstream/main      # 冲突时逐个解决，遵循下表规则
   ```

4. 解决冲突的通用规则：

   | 冲突类型                                                             | 处理方式                                                                                              |
   | -------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
   | 纯追加清单（`test-ids.ts`、`architecture-policy.yaml`、locale 词条） | 两侧都保留                                                                                            |
   | `package.json` 版本号                                                | 取上游版本号                                                                                          |
   | `package.json` 的 `verify:pre-push`                                  | 保留本地「不跑单测」策略，同时吸收上游新增的静态检查                                                  |
   | 上游重构了插入点文件（侧栏、SettingsPage、`index.ts`）               | 取上游结构，再把本地插入点加回                                                                        |
   | 上游删除 / 搬迁了本地改过的文件                                      | 跟随上游搬迁（如 `project-sidebar/`），确认本地逻辑仍在                                               |
   | 上游改了 `test-ids.ts` / `index.ts` 的导出链                         | 检查 `@zcode/shared` 是否仍 re-export `test-ids.js`（曾因上游重写漏掉导致 NewAPI testid 全部 TS2305） |

5. 验证（见下），提交合并，推送 `fork main`。

## 验证清单

本地（Windows 需要 8GB 堆）：

```bash
pnpm install --frozen-lockfile
$env:NODE_OPTIONS="--max-old-space-size=8192"   # PowerShell；bash 用 export
pnpm typecheck
pnpm lint
pnpm run db:schema:check
pnpm run test:architecture
pnpm architecture:check --changed
pnpm test:unit                                  # fork 自有单测（见下）
# third-party 生成物：必须在 LF 工作区执行（WSL / macOS / Linux 均可）。
# Windows 原生检出的 CRLF 会把 copied-components 的 sha256 算成 CRLF 内容，
# 与 Linux CI / 上游生成结果不一致，表现为 inventory 大范围“无意义”变更。
node scripts/licenses.mjs notices
node scripts/licenses.mjs check
```

推送后 CI（`unit-tests.yml`）会跑全量单测；绿了才算完成。

有行为改动时按 AGENTS.md 的约定先补测试与 spec。

## fork 单测入口（上游退役 App 单测之后）

上游 3.17 整体退役了 App/UI 单测：`vitest.config.ts` 只保留 engineering 项目与 CUA，
根 `package.json` 删除 `test:unit`，约 1700 个测试文件被删，也不再提供
`@testing-library/*` 依赖。fork 自建功能的回归守卫因此单独维护：

- `vitest.fork.config.ts`：**独立的** vitest 配置（不改上游 `vitest.config.ts`，减少后续冲突），
  显式列出 fork 测试文件；`pnpm test:unit` / `pnpm test` 指向它。
- 新增 fork 测试时把文件加进该配置的 include 列表。

当前状态（合并 4.0.0 并完成 2026-12-01 收尾后）：**31 个文件 / 425 用例通过、0 skip**（平台相关的
`skipIf` 不计入 skip）。此前三处「待重写」已全部完成并重新登记进 `vitest.fork.config.ts`：

| 文件                                                                     | 处理结果                                                                                                                                                                                                    |
| ------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/services/test/skillSyncService.test.ts`                        | 删除已随 data-sync 下线的旧同步 API 用例，保留并修正 fork 的 ZIP 导入 6 个用例                                                                                                                              |
| `packages/ui/test/skillsSection.test.ts`、`skillZipImportDialog.test.ts` | 已按当前 `SkillsSection`（含 data-sync 入口）与 `SkillZipImportDialog` 重写；弹窗测试改用 `react-dom/client` + `act`，不再依赖已移除的 `@testing-library/react`                                             |
| `packages/desktop/test/autoUpdaterReadyState.test.ts`                    | 已按 4.0 更新器装配重写：`initAutoUpdater` 统一 `await`、开发态 feed override 显式开启、Windows Authenticode 复查用模块 mock 隔离；原先 `it.skip` 的 14 个用例与 3 个只跑 darwin/linux 的参数化用例全部恢复 |

> `verify:pre-push` 保留 fork 的「不跑 App/工程单测」策略（单测在 `unit-tests.yml` 跑），
> 但静态门禁与上游一致：工作区检查、E2E 远程目标清单、lint、过时文档措辞、schema、架构工具测试、
> 变更架构检查。

## 新增定制时的纪律

1. **新增优先**：新功能尽量落到新文件 + 一处注册点，不要改上游函数体。Lark CLI 是正例（零冲突），
   NewAPI 纵切是次优（17 新文件 + 少量插入）。
2. **就地改写必须加标记**：`// 本仓库定制：<原因>`，合并时按标记逐一核对。
3. **架构门禁登记**：新增到未受控目录的文件会被 `architecture:check` 判为 `unmanaged-new-file`，
   在 `architecture-policy.yaml` 的 `exceptions` 里按域追加一条（`rule` + `paths` + `reason`）。
   这是上游自己也使用的机制。
4. **先写 spec**：行为改动先在 `docs/` 或 `specs/` 落 spec（含验收场景），再写代码。
5. **不要为了少冲突而拆散状态**：上游的 `max-file-lines` 等门禁优先用豁免登记，而不是机械拆分。
