import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

export async function listAwsProfiles() {
  const paths = [join(homedir(), ".aws", "config"), join(homedir(), ".aws", "credentials")];
  const contents = await Promise.all(paths.map(readOptionalFile));
  const names = new Set<string>();

  for (const content of contents) {
    for (const name of parseAwsProfileNames(content)) {
      names.add(name);
    }
  }

  if (process.env.AWS_PROFILE) {
    names.add(process.env.AWS_PROFILE);
  }

  if (names.size === 0) {
    names.add("default");
  }

  return [...names].sort((a, b) => {
    if (a === "default") return -1;
    if (b === "default") return 1;
    return a.localeCompare(b);
  });
}

export function parseAwsProfileNames(content: string) {
  const names = new Set<string>();
  const sectionPattern = /^\s*\[([^\]]+)]/gm;
  let match: RegExpExecArray | null;

  while ((match = sectionPattern.exec(content)) !== null) {
    const rawName = match[1]?.trim();
    if (!rawName) continue;
    names.add(rawName.startsWith("profile ") ? rawName.slice(8).trim() : rawName);
  }

  return [...names];
}

async function readOptionalFile(path: string) {
  try {
    return await readFile(path, "utf8");
  } catch {
    return "";
  }
}

