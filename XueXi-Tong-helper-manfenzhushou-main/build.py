#!/usr/bin/env python3
"""Assemble the userscript: new source parts + the proven Typr font parser."""
import pathlib
import re

ROOT = pathlib.Path(__file__).resolve().parent
SRC = ROOT / "src"
OUT = ROOT / "满分助手-2.2.4.user.js"
REF = ROOT / "reference-v2.1.6.js"


def read(name):
    return (SRC / name).read_text(encoding="utf-8")


def extract_typr():
    lines = REF.read_text(encoding="utf-8").splitlines()
    start = next(i for i, line in enumerate(lines) if line.startswith("  function getDefaultExportFromCjs(x)"))
    end = next(i for i, line in enumerate(lines) if line.startswith("  const Typr$1 = getDefaultExportFromCjs(Typr)"))
    block = "\n".join(lines[start:end]).rstrip()
    # keep indentation consistent with the assembled file
    block = "\n".join(line[2:] if line.startswith("  ") else line for line in block.splitlines())
    return block + "\n\tvar typr_default = getDefaultExportFromCjs(Typr);\n"


def main():
    parts = [read("01_head.js"), read("02_ui.js"), read("03_ui_mount.js"), read("04_core.js"), read("05_cx_start.js")]
    source = "\n".join(parts)
    typr = extract_typr()
    assert "___TYPR_PLACEHOLDER___" in source
    source = source.replace("___TYPR_PLACEHOLDER___", typr)
    leftover = re.findall(r"___[A-Z_]+___", source)
    assert not leftover, leftover
    OUT.write_text(source, encoding="utf-8")
    print(f"wrote {OUT} ({len(source)} chars, {source.count(chr(10)) + 1} lines)")


if __name__ == "__main__":
    main()
