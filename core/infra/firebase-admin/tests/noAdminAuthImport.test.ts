import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

// Regressão do erro de produção ERR_REQUIRE_ESM: o
// `firebase-admin/auth` arrasta jose (ESM puro) e quebra o
// carregamento CommonJS do runtime da Vercel, derrubando com 500
// todas as rotas que verificam ID token. Este teste varre o
// código-fonte e garante que nenhum arquivo volte a importá-lo —
// a verificação de tokens e a exclusão de usuários vivem em
// verifyIdToken.ts / identityToolkit.ts, só com node:crypto.

const IMPORT_PATTERN =
  /(?:from\s+["']firebase-admin\/auth["']|require\(\s*["']firebase-admin\/auth["']\s*\)|import\(\s*["']firebase-admin\/auth["']\s*\))/;

const ROOT = join(__dirname, "..", "..", "..", "..");
const SCAN_DIRS = ["app", "core"];
const THIS_FILE = relative(ROOT, __filename);

function collectSourceFiles(dir: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      files.push(...collectSourceFiles(full));
    } else if (/\.(ts|tsx)$/.test(entry)) {
      files.push(full);
    }
  }
  return files;
}

describe("anti-regressão: firebase-admin/auth fora do código", () => {
  it("nenhum arquivo importa firebase-admin/auth", () => {
    const offenders: string[] = [];
    for (const scanDir of SCAN_DIRS) {
      for (const file of collectSourceFiles(join(ROOT, scanDir))) {
        const rel = relative(ROOT, file);
        if (rel === THIS_FILE) continue;
        if (IMPORT_PATTERN.test(readFileSync(file, "utf8"))) {
          offenders.push(rel);
        }
      }
    }
    expect(offenders).toEqual([]);
  });
});
