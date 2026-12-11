import { stat } from "node:fs/promises";
import type { RomExt } from "./library";
import { romExtOf, romPlatformFor } from "./rom";

export type LoadRequest =
  | { ok: true; path: string; platform: RomExt }
  | { ok: false; error: string };

const QUERY_PREFIX = "path=";

// Matches `C:\x`, `C:/x`, `\\server\share`, and POSIX `/x`, regardless of
// the host OS, so the error for a relative path is the same everywhere.
const ABSOLUTE_PATH = /^(?:[a-zA-Z]:[\\/]|\\\\|\/)/;

// `uri.query` from the extension host is already percent-decoded, so it must
// not go through URLSearchParams (that would decode `%` and `+` a second
// time). `path` is the only parameter: everything after `path=` is the path,
// which keeps `&` inside file names intact.
function pathFromQuery(query: string): string | undefined {
  if (query.startsWith(QUERY_PREFIX)) return query.slice(QUERY_PREFIX.length);
  const at = query.indexOf("&" + QUERY_PREFIX);
  return at === -1 ? undefined : query.slice(at + 1 + QUERY_PREFIX.length);
}

export function parseLoadUri(uri: {
  path: string;
  query: string;
}): LoadRequest {
  if (uri.path !== "/load") {
    return {
      ok: false,
      error: `unknown URI path "${uri.path}" (expected "/load")`,
    };
  }
  const filePath = pathFromQuery(uri.query);
  if (!filePath) {
    return { ok: false, error: 'missing "path" query parameter' };
  }
  if (!ABSOLUTE_PATH.test(filePath)) {
    return { ok: false, error: `path is not absolute: ${filePath}` };
  }
  const platform = romPlatformFor(filePath);
  if (!platform) {
    return {
      ok: false,
      error: `unsupported file extension ".${romExtOf(filePath)}" (expected .gb, .gbc or .gba)`,
    };
  }
  return { ok: true, path: filePath, platform };
}

// Returns an error string, or null when the path is an existing regular file.
export async function checkRomFile(filePath: string): Promise<string | null> {
  try {
    const info = await stat(filePath);
    return info.isFile() ? null : `not a regular file: ${filePath}`;
  } catch {
    return `file not found: ${filePath}`;
  }
}
