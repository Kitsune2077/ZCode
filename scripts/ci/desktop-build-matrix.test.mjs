import { describe, expect, it } from "vitest";
import { buildPlatformMatrix } from "./desktop-build-matrix.mjs";

describe("buildPlatformMatrix", () => {
  it("all / 空值都展开三平台（tag push 没有 inputs）", () => {
    for (const input of ["all", "", undefined, " all "]) {
      const { platforms, matrix } = buildPlatformMatrix(input);
      expect(platforms).toBe("all");
      expect(matrix.include.map((entry) => entry.target_os)).toEqual(["win", "mac", "linux"]);
    }
  });

  it("macos 只含 macOS arm64", () => {
    const { platforms, matrix } = buildPlatformMatrix("macos");
    expect(platforms).toBe("macos");
    expect(matrix.include).toHaveLength(1);
    expect(matrix.include[0]).toMatchObject({
      target_os: "mac",
      arch: "arm64",
      runner: "macos-15",
    });
  });

  it("windows-linux 不含 macOS", () => {
    const { platforms, matrix } = buildPlatformMatrix("windows-linux");
    expect(platforms).toBe("windows-linux");
    expect(matrix.include.map((entry) => entry.target_os)).toEqual(["win", "linux"]);
  });

  it("保留原有矩阵字段（runner / label / skip 开关）", () => {
    const { matrix } = buildPlatformMatrix("all");
    expect(matrix.include.find((entry) => entry.target_os === "win")).toEqual({
      runner: "windows-2022",
      label: "Windows x64",
      target_os: "win",
      arch: "x64",
      skip_by_default: "1",
      skip_when_included: "0",
    });
  });

  it("未知平台集直接报错，不静默返回空矩阵", () => {
    expect(() => buildPlatformMatrix("linux-arm64")).toThrow(/未知 platforms/);
  });
});
