"""Pack explicitly selected UTF-8 files into a byte-capped Markdown prompt."""
import argparse
from pathlib import Path
import re
import sys


def pack(paths, budget, root):
    used = 0
    seen = set()
    for path in paths:
        try:
            source = path.resolve(strict=True)
            name = source.relative_to(root).as_posix()
            if source in seen:
                yield path, None, "duplicate"
                continue
            seen.add(source)
            if (not source.is_file() or ".git" in name.split("/") or
                    any(p.lower().startswith(".env") for p in name.split("/")) or
                    source.suffix.lower() in {".pem", ".key", ".p12", ".pfx"} or
                    source.name in {"id_rsa", "id_ed25519"}):
                yield path, None, "blocked"
                continue
            remaining = budget - used
            with source.open("rb") as stream:
                raw = stream.read(remaining + 1)
            if len(raw) > remaining:
                yield path, None, "over budget"
                continue
            body = raw.decode("utf-8")
            if "\0" in body:
                yield path, None, "binary"
                continue
            longest = max((len(m[0]) for m in re.finditer(r"`+", body)), default=0)
            fence = "`" * max(3, longest + 1)
            block = f"## {name!r}\n\n{fence}\n{body}\n{fence}\n\n".encode()
            if len(block) > remaining:
                yield path, None, "over budget"
                continue
            used += len(block)
            yield path, block, "included"
        except (OSError, ValueError, RuntimeError) as error:
            yield path, None, type(error).__name__


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--bytes", type=int, default=32000)
    parser.add_argument("files", type=Path, nargs="+")
    args = parser.parse_args()
    if not 0 < args.bytes <= 100_000_000:
        parser.error("budget must be 1 to 100000000 bytes")
    total = 0
    for path, block, status in pack(args.files, args.bytes, Path.cwd().resolve()):
        print(status, repr(str(path)), file=sys.stderr)
        if block:
            sys.stdout.buffer.write(block)
            total += len(block)
    print(f"{total}/{args.bytes} bytes", file=sys.stderr)
    return int(total == 0)


if __name__ == "__main__":
    raise SystemExit(main())
