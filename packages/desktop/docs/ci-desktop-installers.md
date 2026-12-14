# CI：构建并发布桌面安装包

`.github/workflows/build-desktop.yml`

## 动机

本地打一个平台的包要 20 分钟，而且 Windows / macOS / Linux 各有原生工具链
（NSIS / hdiutil+codesign / rpm+pacman），一台机器做不了全矩阵。交给 CI 之后：

- **可追溯**：产物、版本、commit、内置飞书 CLI 的来源与摘要都进 Release 说明；
- **更快**：pnpm store 与 Electron / electron-builder 二进制缓存跨运行复用；
- **多平台**：矩阵并行，单平台失败不拖垮其它平台。

## 触发

| 方式                                   | 行为                                                     |
| -------------------------------------- | -------------------------------------------------------- |
| 推送 `v*` tag                          | 构建全矩阵，并为该 tag 创建/更新 Release                 |
| `workflow_dispatch` + `release_tag`    | 同上，发布到指定 tag（tag 不存在则基于当前 commit 创建） |
| `workflow_dispatch` 不带 `release_tag` | 只产出 workflow artifacts，不建 Release                  |

手动输入：

| 输入                    | 默认  | 作用                                                        |
| ----------------------- | ----- | ----------------------------------------------------------- |
| `release_tag`           | 空    | 发布目标 tag；留空则只产出 artifacts                        |
| `lark_cli_version`      | 空    | 钉死内置飞书 CLI 版本；留空跟随 npm latest                  |
| `include_remote_assets` | false | 是否一并构建远端工作区预编译资源（mock-cdn）                |
| `platforms`             | all   | 构建平台集：`all` / `macos` / `windows-linux`（见下节补建） |

## 发版前提与平台补建

`release` job 用 `always()` 在矩阵结束后执行，但**只有 Windows 是发版前提**（fork 的主分发平台）：
Windows 成功即创建/更新 Release，Linux / macOS 成功则一并上传；任一矩阵腿失败/取消都不再跳过
发版。2026-12-11 的 4.2 构建即因 macOS runner 未获分配（job 15 分钟内未执行任何 step 后被
cancelled），Windows/Linux 虽然成功却没有产出任何 Release。

| `platforms`             | 构建      | 发版行为                                                                  |
| ----------------------- | --------- | ------------------------------------------------------------------------- |
| `all`（默认，tag push） | 三平台    | Windows 成功即发版；Linux/macOS 成功则一并上传，缺失只告警                |
| `macos`                 | 仅 macOS  | **附加模式**：要求 Release 已存在，上传 DMG，并用已有 build-info 重建说明 |
| `windows-linux`         | Win+Linux | 附加模式：要求 Release 已存在；Windows 成功即上传并重建说明               |

补建 macOS（runner 容量恢复后）：

```bash
gh workflow run build-desktop.yml -R Kitsune2077/ZCode --ref main \
  -f release_tag=v4.2.0 -f platforms=macos
```

- 附加模式不会创建 Release；目标 Release 不存在时直接报错，避免把单个平台的产物发成“完整版本”。
- Release 里没有 Windows build-info（改造前创建的旧 Release）时，补建只附加产物、不重写说明，
  并给出 warning。
- macOS job 未获分配时整条 run 仍标红（失败可见），但 Release 与其它平台产物照常产出。

## 矩阵与产物目标

| runner              | 目标        | 产物                                                                   |
| ------------------- | ----------- | ---------------------------------------------------------------------- |
| `windows-2022`      | win / x64   | NSIS 安装包 `.exe` + **便携 ZIP**（解压即用，内容等同 `win-unpacked`） |
| `macos-15`（arm64） | mac / arm64 | `.dmg` + `.zip`（未签名）                                              |
| `ubuntu-22.04`      | linux / x64 | `.AppImage`（便携）+ `.deb` + `.rpm` + `.pkg.tar.zst`（pacman）        |

产物目标由 `packages/desktop/electron-builder.config.js` 决定，矩阵只选择平台与架构。
macOS arm64 使用 `macos-15`（Apple Silicon；`macos-14` 在当前 GitHub 配置下报
"not supported"）。未配置签名证书时产物为未签名 `.dmg` / `.zip`，首次打开会触发
Gatekeeper 提示；签名与公证见文末「后续可扩展」。Intel macOS 需要 `macos-13`；
矩阵条目集中在 `scripts/ci/desktop-build-matrix.mjs`，需要时在那里追加。

### 便携 ZIP

Windows 的 `zip` target 与 `nsis` 并列输出，zip 内就是 `win-unpacked` 那棵目录树
（`ZCode.exe` + `resources/`）：解压到任意位置双击 `ZCode.exe` 即可运行，不需要管理员权限、
不写注册表；应用数据仍保存在用户目录的 `.zcode` 下，因此与安装版共享同一份配置。
体积与安装包接近（都约 150 MB 量级），Release 说明里用「形态」列区分两者。

加入第二个产物不影响既有打包流程：`bundle.mjs` 的 `findBuiltArtifact` 只认
`artifactExtensionsByOs`（win 为 `[".exe"]`），体积审计仍固定审计 NSIS 安装包。

`scripts/ci/desktop-release-info.mjs` 把 win 的 `.zip` 也视为主产物，并按扩展名标注「形态」，
因此 Release 说明会同时列出安装包与便携包。

## 构建期环境

| 变量                       | 值           | 说明                                                                                                       |
| -------------------------- | ------------ | ---------------------------------------------------------------------------------------------------------- |
| `ZCODE_ENV`                | `production` | 决定产物版本身份与内置 Provider 配置环境；不设时仓库按 `test` 处理                                         |
| `ELECTRON_MIRROR`          | npmmirror    | 与 `mise.toml` 的 env 段一致，避免直连 GitHub 拉 Electron                                                  |
| `ZCODE_SKIP_REMOTE_ASSETS` | 平台相关     | Windows 默认 `1`（runner 缺 xz，`.tar.xz` 解包会失败）；mac/linux 默认 `0`；`include_remote_assets` 可覆盖 |
| `ZCODE_LARK_CLI_VERSION`   | 来自输入     | 透传给 `prepare-bundled-lark-cli.mjs`                                                                      |
| `HUSKY`                    | `0`          | 跳过 git hook 安装                                                                                         |

表达式用了 `"1"` / `"0"` 两个非空字符串而不是空串：GitHub 表达式里空串为假值，
`a && '' || b` 会落到 `b`，是常见陷阱。

## 缓存

- pnpm store：`actions/setup-node` 的 `cache: pnpm`；
- Electron runtime 与 electron-builder 辅助二进制（NSIS / winCodeSign / appimage 工具）：
  `actions/cache`，key 按 `runner.os` + `pnpm-lock.yaml` 哈希，跨提交可复用；
- 未缓存 `prepare:runtime-assets` 的中间产物（`bundled-agents` / `bundled-tools`）：
  它们是构建产物，缓存会带来陈旧风险；`prepare:lark-cli` 自身有版本+摘要幂等，命中即跳过下载。

## 可追溯性

每个矩阵 job 跑 `scripts/ci/desktop-release-info.mjs collect`，产出一份
`build-info-<os>-<arch>.json`，内含：版本、commit、平台/架构、
每个产物的 sha256 与大小、内置飞书 CLI 的版本与来源 URL 与归档摘要、是否包含远端资源。

Release job 用 `render` 汇总成说明正文（平台/架构/产物/大小/SHA256 表格 + 说明段落），
并把安装包、`.blockmap` 与 `build-info-*.json` 一起挂到 Release（blockmap 供 electron-updater
增量更新；build-info 供 `platforms=macos` 等补建运行合并已有平台元数据、重建完整说明）。

### 官方更新日志

`render` 按本次发布的版本号（build-info 里的 `version`，取自根 `package.json`）在说明正文里
附上**官方**（`zai-org/ZCode`）同版本的更新日志，让 fork 的 Release 自带「这一版改了什么」：

- 数据源与取法复用 `scripts/ci/official-release-notes.mjs`——与 `upstream-sync.yml` 给同步 PR
  贴官方日志同源：先取官方 update manifest（`zcode.z.ai`，stable → preview），未命中再取官方
  GitHub Release 的正文。**版本号完全一致才采用**，不把相邻版本的说明贴到错误的 Release。
- 位置在说明正文**末尾**，标题为 `## 官方更新日志（v<版本>）`。官方日志自带的标题整体降一级
  （代码围栏内不动），成为该节的子标题；节末注明来源与「本安装包由本仓库构建，另含本仓库的
  定制改动」——官方说明不代表本仓库的完整变更。原有内容（构建来源、产物表格、「说明」）的
  位置与文字不变。
- 取不到（官方尚未发布该版本的说明、网络失败、fork 版本号与官方不一致）时**省略整节**：
  不报错、不影响发布，产物表格与校验信息不依赖网络。
- GitHub（`.github/workflows/build-desktop.yml`）与 Gitea（`.gitea/workflows/build-desktop-win.yml`）
  两条发布链路都经同一个 `render`，不在 workflow 里各写一份。
- 回归守卫：`scripts/ci/desktop-release-info.test.mjs`（登记在 `vitest.fork.config.ts`），
  覆盖 manifest 提取与版本匹配、两个来源的回退与失败降级、说明正文中该节的有无与位置、
  标题降级；用例一律注入假 `fetch`，不访问网络。

跨平台逻辑刻意放在 Node 脚本里而不是 workflow 的 shell 步骤：三种 runner 跑同一份代码，
且**能在本地用真实 dist 目录验证**——workflow 本身在仓库里无法执行验证。

### artifact 内的目录结构（踩过一次）

`actions/upload-artifact` 会保留「本次所有上传路径的**公共祖先**」之下的目录结构。
最初 `collect` 把 build-info 写在仓库根，与 `packages/desktop/dist/*.exe` 一起上传，
公共祖先成了工作区根，于是安装包在 artifact 内是 `packages/desktop/dist/X.exe`。
发布 job 当时对下载目录做 `find … -maxdepth 1`，只看得到顶层那份 build-info（又被
`! -name '*.json'` 过滤掉），因此报「没有可发布的产物」。

现在两处一起兜住：

1. build-info 改写到 `packages/desktop/dist/` 下，全部上传路径同属该目录，artifact 内即扁平；
2. 发布 job 仍然先做一次摊平（并检查同名冲突），兼容将来又出现嵌套的情况。

## 验证状况

- 已本地实测：`collect`（识别主产物、便携包与 blockmap、计算 sha256、读取飞书 CLI 来源）、
  `render`（表格与说明生成）、workflow YAML 可被 `yaml` 解析且矩阵/env/步骤结构正确。
- **CI 实测**：三平台矩阵均已成功产出（2026-12-01 的运行：Windows / Linux / macOS 全部成功，
  并完成发版）；首次运行暴露的 artifact 嵌套问题已修复。2026-12-11 的 4.2 构建只有 macOS
  因 runner 未获分配被取消，本改造后不再阻塞发版。
- **macOS arm64**：矩阵项使用 `macos-15`，2026-12-01 实测成功（约 18 分钟产出 `.dmg` + `.zip`）。
  2026-12-11 的 4.2 构建中该 job 在 15 分钟内**没有执行任何 step** 后被 cancelled（无日志 blob），
  属于 hosted runner 未获分配（容量问题），不是构建脚本失败。现在 macOS 失败不再阻塞发版，
  容量恢复后用 `platforms=macos` + 同一 `release_tag` 补建即可。未签名 `.dmg` / `.zip`
  首次打开需手动去隔离（预期行为，不是失败）。
- **其它未实测风险**：workflow 整体仍建议先手动 `workflow_dispatch` 验证。最可能的失败点：
  1. Linux 的 `rpm` / `pacman` 目标：已安装 `rpm`、`fakeroot`、`libarchive-tools`，但上游工具链要求可能更多；
     若仍失败，可考虑把这两个目标改为按需构建（需要改 electron-builder 配置，属产品决策）。
  2. `pnpm install --frozen-lockfile`：本地通过，若 lockfile 与 manifest 漂移会失败。
  3. Windows job：`prepare:native-search` 依赖随仓库分发的归档，缺失会失败（本地已验证存在）。
- 首次跑之前建议先手动 `workflow_dispatch` 且**不填** `release_tag`，确认三个平台都出产物后再发布。

## 后续可扩展

- Intel macOS（`macos-13`）与 Windows arm64 / Linux arm64 加入矩阵；
- 追加一个 `verify` job 跑 `pnpm typecheck` / `pnpm lint` / `architecture:check`，把构建与门禁分开；
- CLI 发行包（`pnpm build:zcode`，需要 `ZCODE_DIST_BASE_URL`）另建 workflow；
- macOS 签名与公证（`ZCODE_ENABLE_MAC_SIGN=1` + 证书 secrets），以及 Windows 代码签名。
