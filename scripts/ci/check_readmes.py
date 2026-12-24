import subprocess
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
SOURCE_SUFFIXES = {".py", ".ts", ".tsx", ".sql", ".css", ".mjs", ".js", ".sh", ".tf", ".hcl", ".yaml"}
ROOTS = ("apps/", "scripts/", "infra/")


def main() -> int:
    output = subprocess.run(["git", "ls-files", "-z"], cwd=REPO_ROOT, check=True, capture_output=True).stdout
    tracked = {name for name in output.decode().split("\0") if name}
    directories = sorted(
        {
            str(Path(name).parent)
            for name in tracked
            if name.startswith(ROOTS) and Path(name).suffix in SOURCE_SUFFIXES and "/public/" not in f"/{name}"
        }
    )
    missing = [directory for directory in directories if f"{directory}/README.md" not in tracked]
    for directory in missing:
        print(f"::error file={directory}::missing README.md (AGENTS.md §4.2)")
    if missing:
        print(f"{len(missing)} source director(ies) without README.md")
        return 1
    print(f"ok: {len(directories)} source directories documented")
    return 0


if __name__ == "__main__":
    sys.exit(main())
