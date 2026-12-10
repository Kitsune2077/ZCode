import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const root = resolve(import.meta.dirname, "..");
const source = join(root, "scripts/windows-runtime-host");
export const windowsUpdateSignatureFilename = "zcode-update-signature.exe";
const binaryDigests = {
  "zcode-runtime-host.exe": "binary",
  "zcode-installer-process-helper.exe": "installerProcessHelper",
};
const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");

export function resolveRuntimeHostBuild(
  arch,
  hostPlatform = process.platform,
  compiler = process.env.ZCODE_WINDOWS_CXX,
) {
  if (arch !== "x64" && arch !== "arm64")
    throw new Error(`Unsupported runtime host architecture: ${arch}`);
  return {
    configureArgs:
      hostPlatform === "win32"
        ? ["-G", "Visual Studio 17 2022", "-A", arch === "arm64" ? "ARM64" : "x64"]
        : [
            "-DCMAKE_SYSTEM_NAME=Windows",
            `-DCMAKE_CXX_COMPILER=${compiler || (arch === "arm64" ? "aarch64-w64-mingw32-clang++" : "x86_64-w64-mingw32-g++")}`,
          ],
  };
}

export function verifyRuntimeHostPe(bytes, arch) {
  const header = bytes.length >= 64 ? bytes.readUInt32LE(60) : -1;
  if (
    bytes.toString("ascii", 0, 2) !== "MZ" ||
    header < 0 ||
    header + 6 > bytes.length ||
    bytes.toString("ascii", header, header + 4) !== "PE\0\0"
  ) {
    throw new Error("Invalid runtime host PE binary");
  }
  if (bytes.readUInt16LE(header + 4) !== (arch === "arm64" ? 0xaa64 : 0x8664))
    throw new Error("Runtime host architecture mismatch");
}

async function sourceDigest() {
  const hash = createHash("sha256");
  for (const name of ["main.cpp", "installer-process-helper.cpp", "CMakeLists.txt"])
    hash.update(await readFile(join(source, name)));
  return hash.digest("hex");
}

async function buildSourceDigests(withUpdateSignature) {
  return {
    source: await sourceDigest(),
    ...(withUpdateSignature
      ? { updateSignatureSource: digest(await readFile(join(source, "update-signature.cpp"))) }
      : {}),
  };
}

function runtimeHostBinaries(withUpdateSignature) {
  return Object.entries({
    ...binaryDigests,
    ...(withUpdateSignature ? { [windowsUpdateSignatureFilename]: "updateSignature" } : {}),
  });
}

function run(args) {
  return new Promise((resolveRun, reject) => {
    const child = spawn(process.env.CMAKE || "cmake", args, { stdio: "inherit" });
    child.once("error", reject);
    child.once("exit", (code) =>
      code === 0 ? resolveRun() : reject(new Error(`Runtime host CMake failed: ${code}`)),
    );
  });
}

// fork 定制：mingw-w64 的 libwintrust 缺 Win10 引入的 CryptCATAdmin*（*2 后缀）导出
// （MSVC wintrust.lib 有），交叉构建 zcode-update-signature 会 undefined reference
// （2026-12-10 run 111 实测）。这里用 dlltool 生成只含缺失符号的补充导入库，
// 交给 CMakeLists 的 ZCODE_MINGW_WINTRUST_COMPAT 分支接在系统库之后链接。
// 符号在 Win10+ 的 wintrust.dll 中真实存在，只是 mingw 导入库没导出它们。
async function ensureMingwWintrustCompat(work, compiler) {
  const defPath = join(work, "wintrust-compat.def");
  const libPath = join(work, "libwintrust-compat.a");
  await writeFile(
    defPath,
    [
      "LIBRARY wintrust.dll",
      "EXPORTS",
      "  CryptCATAdminAcquireContext2",
      "  CryptCATAdminCalcHashFromFileHandle2",
      "",
    ].join("\n"),
  );
  // dlltool 名称跟随编译器前缀：x86_64-w64-mingw32-g++ → x86_64-w64-mingw32-dlltool。
  const dlltool =
    process.env.ZCODE_WINDOWS_DLLTOOL?.trim() ||
    `${compiler.replace(/-(g\+\+|gcc|clang\+\+|clang)$/u, "")}-dlltool`;
  return new Promise((resolveRun, reject) => {
    const child = spawn(dlltool, ["-d", defPath, "-l", libPath], { stdio: "inherit" });
    child.once("error", reject);
    child.once("exit", (code) =>
      code === 0 ? resolveRun(libPath) : reject(new Error(`dlltool failed: ${code}`)),
    );
  });
}

export async function isRuntimeHostReady(outputDir, arch, { withUpdateSignature = false } = {}) {
  try {
    const manifest = JSON.parse(await readFile(join(outputDir, "build.json"), "utf8"));
    for (const [key, value] of Object.entries(await buildSourceDigests(withUpdateSignature))) {
      if (manifest[key] !== value) return false;
    }
    for (const [name, key] of runtimeHostBinaries(withUpdateSignature)) {
      const bytes = await readFile(join(outputDir, name));
      verifyRuntimeHostPe(bytes, arch);
      if (manifest[key] !== digest(bytes)) return false;
    }
    return true;
  } catch {
    return false;
  }
}

export async function buildRuntimeHost({ arch, outputDir, withUpdateSignature = false }) {
  const plan = resolveRuntimeHostBuild(arch);
  const binaries = runtimeHostBinaries(withUpdateSignature);
  const manifest = await buildSourceDigests(withUpdateSignature);
  const work = await mkdtemp(join(tmpdir(), "zcode-runtime-host-"));
  try {
    const configureArgs = [...plan.configureArgs, "-DCMAKE_BUILD_TYPE=Release"];
    if (withUpdateSignature && process.platform !== "win32") {
      // 交叉构建：补 mingw 导入库缺失的 wintrust 导出（见 ensureMingwWintrustCompat）。
      const compiler =
        process.env.ZCODE_WINDOWS_CXX?.trim() ||
        (arch === "arm64" ? "aarch64-w64-mingw32-clang++" : "x86_64-w64-mingw32-g++");
      const compatLib = await ensureMingwWintrustCompat(work, compiler);
      configureArgs.push(`-DZCODE_MINGW_WINTRUST_COMPAT=${compatLib}`);
    }
    await run(["-S", source, "-B", work, ...configureArgs]);
    await run([
      "--build",
      work,
      "--config",
      "Release",
      "--target",
      ...binaries.map(([name]) => name.slice(0, -4)),
    ]);
    const releaseDir = join(work, ...(process.platform === "win32" ? ["Release"] : []));
    const outputs = await Promise.all(
      binaries.map(async ([name, key]) => {
        const bytes = await readFile(join(releaseDir, name));
        verifyRuntimeHostPe(bytes, arch);
        manifest[key] = digest(bytes);
        return [name, bytes];
      }),
    );
    await mkdir(outputDir, { recursive: true });
    for (const [name, bytes] of outputs) await writeFile(join(outputDir, name), bytes);
    await writeFile(join(outputDir, "build.json"), JSON.stringify(manifest));
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const args = process.argv.slice(2);
  const arch =
    args.find((arg) => arg.startsWith("--arch="))?.slice(7) ||
    process.env.ZCODE_TARGET_ARCH ||
    process.arch;
  const outputDir =
    args.find((arg) => arg.startsWith("--output-dir="))?.slice(13) ||
    join(root, "packages/desktop/bundled-tools", `win32-${arch}`, "runtime-host");
  const withUpdateSignature = args.includes("--with-update-signature");
  if (!args.includes("--if-windows") || process.platform === "win32") {
    if (
      !args.includes("--ensure") ||
      !(await isRuntimeHostReady(outputDir, arch, { withUpdateSignature }))
    ) {
      await buildRuntimeHost({ arch, outputDir, withUpdateSignature });
    }
  }
}
