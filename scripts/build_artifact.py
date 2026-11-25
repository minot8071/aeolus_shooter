# Bundles the modular ES codebase into a single self-contained HTML build in dist/standalone.html
# Mirrors scripts/build-artifact.mjs for environments where Python is available without Node.js.

from pathlib import Path
import re

ROOT = Path(__file__).resolve().parent.parent

MODULE_ORDER = [
    "src/shared/constants.js",
    "src/shared/weapons.js",
    "src/shared/maps.js",
    "src/shared/simulation.js",
    "src/client/storage.js",
    "src/client/audio.js",
    "src/client/transport.js",
    "src/client/renderer.js",
    "src/client/ui.js",
    "src/client/main.js",
]


def strip_imports_and_exports(code: str) -> str:
    code = re.sub(
        r"(?m)^\s*import\s+[\s\S]*?from\s+['\"][^'\"]+['\"];?\s*$",
        "",
        code,
    )
    code = re.sub(
        r"(?m)^\s*export\s+(const|let|var|function|class)\s+",
        r"\1 ",
        code,
    )
    code = re.sub(
        r"(?m)^\s*export\s+\{[\s\S]*?\};?\s*$",
        "",
        code,
    )
    return code


def main() -> None:
    chunks = []
    for rel in MODULE_ORDER:
        raw = (ROOT / rel).read_text(encoding="utf-8")
        chunks.append(f"// ---- {rel} ----\n{strip_imports_and_exports(raw)}")

    bundled_js = "(function () {\n'use strict';\n" + "\n\n".join(chunks) + "\n})();"

    css = (ROOT / "styles/main.css").read_text(encoding="utf-8")
    css = css.replace(":root {", "#app {")
    css = re.sub(r"0\.(66|68|70|72|74)rem", "0.75rem", css)

    html = (ROOT / "index.html").read_text(encoding="utf-8")
    html = html.replace(
        '<link rel="stylesheet" href="./styles/main.css" />',
        f"  <style>\n{css}\n  </style>",
    )
    html = html.replace(
        '<script type="module" src="./src/client/main.js"></script>',
        f"  <script>\n{bundled_js}\n  </script>",
    )

    dist_dir = ROOT / "dist"
    dist_dir.mkdir(parents=True, exist_ok=True)
    out_path = dist_dir / "standalone.html"
    out_path.write_text(html, encoding="utf-8")
    print(f"[PASS] Bundled standalone HTML ({round(len(html) / 1024)} KB) -> {out_path}")


if __name__ == "__main__":
    main()
