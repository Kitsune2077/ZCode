// 生成 build-desktop.yml 的构建矩阵（GitHub Actions strategy.matrix）。
//
// 为什么放在脚本里：`platforms` 输入要在 job 启动前决定矩阵，而 workflow 的
// matrix 不能依赖 step——用 resolve job 调用本脚本输出 JSON，再由 build job
// `fromJSON` 展开。纯函数导出便于单测；CLI 只输出 GITHUB_OUTPUT 格式：
//   matrix={"include":[...]}
//   platforms=all
//
// 说明与发版前提见 packages/desktop/docs/ci-desktop-installers.md。

import { pathToFileURL } from "node:url";

const PLATFORM_ENTRIES = {
  // 3.18 起 Windows 构建需要 CMake + MSVC 生成 Runtime Host；windows-latest
  // 在 2026 的镜像里没有可用 VS 实例，固定 windows-2022 避免构建环境漂移。
  win: {
    runner: "windows-2022",
    label: "Windows x64",
    target_os: "win",
    arch: "x64",
    // Windows runner 上 bsdtar 解 .tar.xz 需要外部 xz，缺失时会直接失败；
    // 因此默认跳过远端资产，需要时用 include_remote_assets 覆盖。
    skip_by_default: "1",
    skip_when_included: "0",
  },
  // macOS arm64：macos-15 为 Apple Silicon runner（macos-14 在当前 GitHub
  // 配置下报 "not supported"）。hosted runner 容量不足时可能整条 job 未获分配。
  mac: {
    runner: "macos-15",
    label: "macOS arm64",
    target_os: "mac",
    arch: "arm64",
    skip_by_default: "0",
    skip_when_included: "0",
  },
  linux: {
    runner: "ubuntu-22.04",
    label: "Linux x64",
    target_os: "linux",
    arch: "x64",
    skip_by_default: "0",
    skip_when_included: "0",
  },
};

const PLATFORM_SETS = {
  all: ["win", "mac", "linux"],
  macos: ["mac"],
  "windows-linux": ["win", "linux"],
};

/**
 * @param {string | undefined} platforms workflow_dispatch 的 platforms 输入；
 *   空值（tag push 没有 inputs）按 all 处理。
 * @returns {{ platforms: string; matrix: { include: Record<string, string>[] } }}
 */
export function buildPlatformMatrix(platforms) {
  const normalized = (platforms ?? "").trim() || "all";
  const selected = PLATFORM_SETS[normalized];
  if (!selected) {
    throw new Error(`未知 platforms=${normalized}；支持 ${Object.keys(PLATFORM_SETS).join(" / ")}`);
  }
  return {
    platforms: normalized,
    matrix: { include: selected.map((key) => ({ ...PLATFORM_ENTRIES[key] })) },
  };
}

function main() {
  const { matrix, platforms } = buildPlatformMatrix(process.env.PLATFORMS);
  // 单行 JSON：GitHub Actions 的 GITHUB_OUTPUT 每个 key 占一行。
  console.log(`matrix=${JSON.stringify(matrix)}`);
  console.log(`platforms=${platforms}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
