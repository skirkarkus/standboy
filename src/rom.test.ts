import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";

const settings = vi.hoisted(() => ({ replace: false }));

vi.mock("vscode", () => ({
  window: {
    createOutputChannel: () => ({
      appendLine: () => undefined,
      show: () => undefined,
    }),
  },
}));
vi.mock("./settings", () => ({
  readReplaceSameNameRoms: () => settings.replace,
}));
vi.mock("./database", () => ({
  lookupCanonicalName: vi.fn(async () => "Canonical (World)"),
}));

import { importRomFromPath, romPlatformFor } from "./rom";
import { lookupCanonicalName } from "./database";
import type { Library } from "./library";

describe("romPlatformFor", () => {
  it("maps supported extensions case-insensitively on either separator", () => {
    expect(romPlatformFor("C:\\a\\b.GBC")).toBe("gbc");
    expect(romPlatformFor("/a/b.gb")).toBe("gb");
    expect(romPlatformFor("C:/a/b.Gba")).toBe("gba");
  });

  it("returns undefined for unsupported or missing extensions", () => {
    expect(romPlatformFor("/a/b.nes")).toBeUndefined();
    expect(romPlatformFor("/a.dir/noext")).toBeUndefined();
  });
});

describe("importRomFromPath", () => {
  let dir: string;
  const addRom = vi.fn(async (..._args: unknown[]) => "hash123");
  const library = { addRom } as unknown as Library;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "standboy-rom-"));
    addRom.mockClear();
    settings.replace = false;
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("reads the file and calls addRom with name, canonical name and replace flag", async () => {
    const file = join(dir, "Game.gbc");
    await writeFile(file, new Uint8Array([1, 2, 3]));
    settings.replace = true;

    const hash = await importRomFromPath(library, "/ext", file, "gbc");

    expect(hash).toBe("hash123");
    expect(lookupCanonicalName).toHaveBeenCalledWith(
      "/ext",
      "gbc",
      expect.stringMatching(/^[0-9a-f]{40}$/)
    );
    expect(addRom).toHaveBeenCalledTimes(1);
    const [bytes, ext, name, canonical, replace] = addRom.mock.calls[0] as [
      Uint8Array,
      string,
      string,
      string,
      boolean,
    ];
    expect(Array.from(bytes)).toEqual([1, 2, 3]);
    expect(ext).toBe("gbc");
    expect(name).toBe("Game.gbc");
    expect(canonical).toBe("Canonical (World)");
    expect(replace).toBe(true);
  });

  it("passes replace=false when the setting is off", async () => {
    const file = join(dir, "g.gb");
    await writeFile(file, new Uint8Array([9]));
    await importRomFromPath(library, "/ext", file, "gb");
    expect(addRom.mock.calls[0]?.[4]).toBe(false);
  });

  it("rejects when the file cannot be read, without touching the library", async () => {
    await expect(
      importRomFromPath(library, "/ext", join(dir, "missing.gb"), "gb")
    ).rejects.toThrow();
    expect(addRom).not.toHaveBeenCalled();
  });
});
