import argparse
import ast
import io
import re
import subprocess
import sys
import tokenize
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
PYTHON_SUFFIXES = {".py"}
BLOCK_SUFFIXES = {".sql", ".css"}
LINE_MARKERS = {
    ".tf": ("#", "//", "/*"),
    ".hcl": ("#", "//", "/*"),
    ".sh": ("#",),
    ".yml": ("#",),
    ".yaml": ("#",),
}
GENERATED_NAMES = {".terraform.lock.hcl"}
HEREDOC_START = re.compile(r"<<[-~]?\s*[\"']?([A-Za-z_][A-Za-z0-9_]*)[\"']?")


def tracked_files(suffixes: set[str]) -> list[Path]:
    output = subprocess.run(["git", "ls-files", "-z"], cwd=REPO_ROOT, check=True, capture_output=True).stdout
    paths = [REPO_ROOT / name for name in output.decode().split("\0") if name]
    return sorted(
        path for path in paths if path.suffix in suffixes and path.name not in GENERATED_NAMES and path.is_file()
    )


def comment_lines(text: str, markers: tuple[str, ...]) -> list[int]:
    lines = []
    heredoc_end = None
    for number, line in enumerate(text.splitlines(), start=1):
        stripped = line.strip()
        if heredoc_end is not None:
            if stripped == heredoc_end:
                heredoc_end = None
            continue
        if number == 1 and stripped.startswith("#!"):
            continue
        if stripped.startswith(markers):
            lines.append(number)
            continue
        opening = HEREDOC_START.search(line)
        if opening:
            heredoc_end = opening.group(1)
    return lines


def line_offsets(text: str) -> list[int]:
    offsets = [0]
    for line in text.splitlines(keepends=True):
        offsets.append(offsets[-1] + len(line))
    return offsets


def python_spans(text: str) -> tuple[list[tuple[int, int]], list[tuple[ast.Expr, bool]]]:
    offsets = line_offsets(text)
    spans = []
    for token in tokenize.generate_tokens(io.StringIO(text).readline):
        if token.type != tokenize.COMMENT:
            continue
        if token.start == (1, 0) and token.string.startswith("#!"):
            continue
        start = offsets[token.start[0] - 1] + token.start[1]
        spans.append((start, start + len(token.string)))
    docstrings = []
    for node in ast.walk(ast.parse(text)):
        if isinstance(node, (ast.Module, ast.ClassDef, ast.FunctionDef, ast.AsyncFunctionDef)) and node.body:
            first = node.body[0]
            if (
                isinstance(first, ast.Expr)
                and isinstance(first.value, ast.Constant)
                and isinstance(first.value.value, str)
            ):
                docstrings.append((first, len(node.body) == 1 and not isinstance(node, ast.Module)))
    return spans, docstrings


def block_spans(text: str, line_marker: str | None) -> list[tuple[int, int]]:
    spans = []
    index = 0
    length = len(text)
    while index < length:
        char = text[index]
        if char in ("'", '"'):
            index += 1
            while index < length:
                if text[index] == "\\" and line_marker is None:
                    index += 2
                    continue
                if text[index] == char:
                    if index + 1 < length and text[index + 1] == char and line_marker is not None:
                        index += 2
                        continue
                    break
                index += 1
            index += 1
            continue
        if text.startswith("/*", index):
            end = text.find("*/", index + 2)
            end = length if end == -1 else end + 2
            spans.append((index, end))
            index = end
            continue
        if line_marker and text.startswith(line_marker, index):
            end = text.find("\n", index)
            end = length if end == -1 else end
            spans.append((index, end))
            index = end
            continue
        index += 1
    return spans


def strip_spans(text: str, spans: list[tuple[int, int]], placeholders: dict[int, str] | None = None) -> str:
    result = text
    placeholders = placeholders or {}
    for start, end in sorted(spans, reverse=True):
        if start in placeholders:
            result = result[:start] + placeholders[start] + result[end:]
            continue
        line_start = result.rfind("\n", 0, start) + 1
        line_end = result.find("\n", end)
        line_end = len(result) if line_end == -1 else line_end
        before = result[line_start:start]
        after = result[end:line_end]
        if not before.strip() and not after.strip():
            result = result[:line_start] + result[min(line_end + 1, len(result)) :]
        else:
            result = result[:start].rstrip(" \t") + result[end:]
    return result


def scan(path: Path) -> tuple[int, str | None]:
    text = path.read_text(encoding="utf-8")
    if path.suffix in LINE_MARKERS:
        return len(comment_lines(text, LINE_MARKERS[path.suffix])), None
    if path.suffix in PYTHON_SUFFIXES:
        spans, docstrings = python_spans(text)
        count = len(spans) + len(docstrings)
        if not count:
            return 0, None
        offsets = line_offsets(text)
        docstring_spans = []
        placeholders = {}
        for node, sole_statement in docstrings:
            start = offsets[node.lineno - 1] + node.col_offset
            docstring_spans.append((start, offsets[node.end_lineno - 1] + node.end_col_offset))
            if sole_statement:
                placeholders[start] = "pass"
        fixed = strip_spans(text, spans + docstring_spans, placeholders)
        ast.parse(fixed)
        return count, fixed
    marker = "--" if path.suffix == ".sql" else None
    spans = block_spans(text, marker)
    return len(spans), strip_spans(text, spans) if spans else None


def first_line(path: Path) -> int:
    text = path.read_text(encoding="utf-8")
    if path.suffix in LINE_MARKERS:
        return comment_lines(text, LINE_MARKERS[path.suffix])[0]
    if path.suffix in PYTHON_SUFFIXES:
        spans, docstrings = python_spans(text)
        lines = [text.count("\n", 0, start) + 1 for start, _ in spans] + [node.lineno for node, _ in docstrings]
    else:
        spans = block_spans(text, "--" if path.suffix == ".sql" else None)
        lines = [text.count("\n", 0, start) + 1 for start, _ in spans]
    return min(lines)


def main() -> int:
    parser = argparse.ArgumentParser(description="Enforce the zero-comment rule for sources and configuration")
    parser.add_argument("--fix", action="store_true")
    args = parser.parse_args()
    offenders = 0
    unfixed = 0
    for path in tracked_files(PYTHON_SUFFIXES | BLOCK_SUFFIXES | set(LINE_MARKERS)):
        count, fixed = scan(path)
        if not count:
            continue
        offenders += 1
        relative = path.relative_to(REPO_ROOT)
        if args.fix and fixed is not None:
            path.write_text(fixed, encoding="utf-8")
            print(f"fixed {relative} ({count})")
        elif args.fix:
            unfixed += 1
            print(f"::error file={relative},line={first_line(path)}::{count} full-line comment(s); remove them by hand")
        else:
            print(f"::error file={relative},line={first_line(path)}::{count} comment(s) or docstring(s) found")
    if unfixed:
        print(f"{unfixed} file(s) are never rewritten automatically (.tf, .hcl, .sh, .yml, .yaml)")
        return 1
    if offenders and not args.fix:
        print(f"{offenders} file(s) violate the zero-comment rule (AGENTS.md §4.1)")
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
