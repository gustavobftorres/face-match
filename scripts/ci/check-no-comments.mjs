import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const require = createRequire(resolve(repoRoot, "apps/frontend/package.json"));
const ts = require("typescript");

const SUFFIXES = [".ts", ".tsx", ".mts", ".cts", ".js", ".jsx", ".mjs", ".cjs"];
const DIRECTIVE = /^\/\/\/\s*<reference\s/;
const fix = process.argv.includes("--fix");

function trackedFiles() {
  return execFileSync("git", ["ls-files", "-z"], { cwd: repoRoot })
    .toString()
    .split("\0")
    .filter((name) => name && SUFFIXES.some((suffix) => name.endsWith(suffix)));
}

function scriptKind(name) {
  if (name.endsWith(".tsx")) return ts.ScriptKind.TSX;
  if (name.endsWith(".jsx")) return ts.ScriptKind.JSX;
  if (/\.(m|c)?js$/.test(name)) return ts.ScriptKind.JS;
  return ts.ScriptKind.TS;
}

function commentRanges(name, text) {
  const source = ts.createSourceFile(name, text, ts.ScriptTarget.Latest, true, scriptKind(name));
  const found = new Map();
  const collect = (ranges) => {
    for (const range of ranges || []) {
      const body = text.slice(range.pos, range.end);
      if (range.pos === 0 && body.startsWith("#!")) continue;
      if (DIRECTIVE.test(body)) continue;
      found.set(range.pos, range);
    }
  };
  const visit = (node) => {
    if (node.kind !== ts.SyntaxKind.JsxText) {
      collect(ts.getLeadingCommentRanges(text, node.pos));
      collect(ts.getTrailingCommentRanges(text, node.end));
    }
    for (const child of node.getChildren(source)) visit(child);
  };
  visit(source);
  return [...found.values()].sort((a, b) => a.pos - b.pos);
}

function strip(text, ranges) {
  let result = text;
  for (const range of [...ranges].reverse()) {
    let start = range.pos;
    let end = range.end;
    const braceOpen = result.slice(0, start).match(/\{\s*$/);
    const braceClose = result.slice(end).match(/^\s*\}/);
    if (braceOpen && braceClose && result[start - braceOpen[0].length - 1] !== "=") {
      start -= braceOpen[0].length;
      end += braceClose[0].length;
    }
    const lineStart = result.lastIndexOf("\n", start - 1) + 1;
    let lineEnd = result.indexOf("\n", end);
    if (lineEnd === -1) lineEnd = result.length;
    if (!result.slice(lineStart, start).trim() && !result.slice(end, lineEnd).trim()) {
      result = result.slice(0, lineStart) + result.slice(Math.min(lineEnd + 1, result.length));
    } else {
      result = result.slice(0, start).replace(/[ \t]+$/, "") + result.slice(end);
    }
  }
  return result;
}

let offenders = 0;
for (const name of trackedFiles()) {
  const path = resolve(repoRoot, name);
  const text = readFileSync(path, "utf8");
  const ranges = commentRanges(name, text);
  if (ranges.length === 0) continue;
  offenders += 1;
  if (fix) {
    writeFileSync(path, strip(text, ranges));
    console.log(`fixed ${name} (${ranges.length})`);
  } else {
    const line = text.slice(0, ranges[0].pos).split("\n").length;
    console.log(`::error file=${name},line=${line}::${ranges.length} comment(s) found`);
  }
}

if (offenders > 0 && !fix) {
  console.log(`${offenders} file(s) violate the zero-comment rule (AGENTS.md §4.1)`);
  process.exit(1);
}
