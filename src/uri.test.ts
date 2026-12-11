import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { mkdtemp, rm, writeFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";

vi.mock("vscode", () => ({
  window: {
    createOutputChannel: () => ({
      appendLine: () => undefined,
      show: () => undefined,
    }),
  },
}));

import { checkRomFile, parseLoadUri } from "./uri";

// `query` mirrors what the extension host hands over: already percent-decoded.
function uri(query: string, path = "/load") {
  return { path, query };
}

describe("parseLoadUri", () => {
  it("accepts a Windows path with forward slashes", () => {
    expect(parseLoadUri(uri("path=C:/project/build/game.gbc"))).toEqual({
      ok: true,
      path: "C:/project/build/game.gbc",
      platform: "gbc",
    });
  });

  it("accepts a Windows path with backslashes and an upper-case extension", () => {
    expect(parseLoadUri(uri("path=C:\\project\\build\\GAME.GB"))).toEqual({
      ok: true,
      path: "C:\\project\\build\\GAME.GB",
      platform: "gb",
    });
  });

  it("accepts a POSIX path", () => {
    expect(parseLoadUri(uri("path=/home/me/game.gba"))).toEqual({
      ok: true,
      path: "/home/me/game.gba",
      platform: "gba",
    });
  });

  it("keeps decoded %, + and & inside the path untouched", () => {
    const result = parseLoadUri(uri("path=/home/me/a&b+100%.gbc"));
    expect(result).toMatchObject({ ok: true, path: "/home/me/a&b+100%.gbc" });
  });

  it("finds path after another parameter", () => {
    expect(parseLoadUri(uri("x=1&path=/g.gb"))).toMatchObject({
      ok: true,
      path: "/g.gb",
    });
  });

  it("rejects a missing path parameter", () => {
    expect(parseLoadUri(uri(""))).toMatchObject({ ok: false });
    expect(parseLoadUri(uri("file=/g.gb"))).toMatchObject({ ok: false });
    expect(parseLoadUri(uri("path="))).toMatchObject({ ok: false });
  });

  it("rejects a relative path", () => {
    const result = parseLoadUri(uri("path=build/game.gbc"));
    expect(result).toMatchObject({ ok: false });
    expect(result.ok === false && result.error).toContain("not absolute");
  });

  it("rejects an unsupported extension", () => {
    const result = parseLoadUri(uri("path=/home/me/game.nes"));
    expect(result.ok === false && result.error).toContain('".nes"');
    expect(parseLoadUri(uri("path=/home/me/noext")).ok).toBe(false);
  });

  it("rejects a URI path other than /load", () => {
    const result = parseLoadUri(uri("path=/g.gb", "/play"));
    expect(result.ok === false && result.error).toContain("/play");
  });
});

describe("checkRomFile", () => {
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "standboy-uri-"));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("returns null for an existing regular file", async () => {
    const file = join(dir, "game.gb");
    await writeFile(file, new Uint8Array([1]));
    expect(await checkRomFile(file)).toBeNull();
  });

  it("reports a missing file", async () => {
    expect(await checkRomFile(join(dir, "nope.gb"))).toContain("not found");
  });

  it("reports a directory", async () => {
    const sub = join(dir, "dir.gb");
    await mkdir(sub);
    expect(await checkRomFile(sub)).toContain("not a regular file");
  });
});
