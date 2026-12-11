import * as vscode from "vscode";
import { readFile } from "node:fs/promises";
import { logError } from "./log";
import { Library, type RomExt } from "./library";
import { romSha1 } from "./hash";
import { lookupCanonicalName } from "./database";
import { readReplaceSameNameRoms } from "./settings";

const EXT_MAP: Record<string, RomExt> = {
  gb: "gb",
  gbc: "gbc",
  gba: "gba",
};

// Accepts both separators so a Windows path parses the same on any host.
export function baseName(filePath: string): string {
  return filePath.split(/[\\/]/).pop() ?? "";
}

export function romExtOf(filePath: string): string {
  const name = baseName(filePath);
  const dot = name.lastIndexOf(".");
  return dot === -1 ? "" : name.slice(dot + 1).toLowerCase();
}

export function romPlatformFor(filePath: string): RomExt | undefined {
  return EXT_MAP[romExtOf(filePath)];
}

// Shared by the file picker and the URI handler. Throws on read/index
// failure; callers own the user-facing error message.
export async function importRomFromPath(
  library: Library,
  extensionRoot: string,
  filePath: string,
  platform: RomExt
): Promise<string> {
  const buf = (await readFile(filePath)) as Uint8Array<ArrayBuffer>;
  const name = baseName(filePath) || "rom";
  const sha1 = romSha1(buf);
  const canonical = await lookupCanonicalName(extensionRoot, platform, sha1);
  // null records "we looked, no match" → sets canonicalChecked so backfill skips.
  return library.addRom(
    buf,
    platform,
    name,
    canonical,
    readReplaceSameNameRoms()
  );
}

export async function pickAndImportRom(
  library: Library,
  extensionRoot: string
): Promise<string | null> {
  const picked = await vscode.window.showOpenDialog({
    canSelectMany: false,
    openLabel: "Load ROM",
    filters: { "Game Boy ROMs": ["gb", "gbc", "gba"] },
  });
  if (!picked || picked.length === 0) return null;
  const uri = picked[0]!;
  const platform = romPlatformFor(uri.path);
  if (!platform) {
    void vscode.window.showErrorMessage(
      `Standboy: unsupported file extension ".${romExtOf(uri.path)}"`
    );
    return null;
  }
  try {
    return await importRomFromPath(
      library,
      extensionRoot,
      uri.fsPath,
      platform
    );
  } catch (err) {
    logError("rom import failed", err);
    void vscode.window.showErrorMessage("Standboy: failed to read ROM file.");
    return null;
  }
}
