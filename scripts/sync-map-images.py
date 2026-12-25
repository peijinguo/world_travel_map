"""Keep light WebP copies of the big official map drawings the live maps sit on.

The resorts serve these as 0.4 to 3.5 MB PNG / JPEG files, which take seconds on
a phone. The copy is named after the source bytes, so a redrawn map gets a new
file; a URL that is not in src/data/mapMirror.json is loaded from the resort.
"""
import hashlib
import io
import json
import re
import urllib.request
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public/assets/mirror"
INDEX = ROOT / "src/data/mapMirror.json"


def urls():
    moiwa = (ROOT / "src/data/moiwaLiftStatus.js").read_text("utf-8")
    zao = "https://zaomountainresort.com/wp-content"
    return {
        "kokusai": "https://www.sapporo-kokusai.jp/slopes/images/slopemap.png",
        "zao-base": f"{zao}/uploads/2025/12/ed53c4ff5e3d9f4e6125d52781bc7b50-scaled.jpg",
        "zao-live": f"{zao}/themes/zao-spa-mobile/img/map/map02.png",
        **{f"moiwa-{d}": u for u, d in re.findall(r'"background": "([^"]*_(pc|sp)\.jpg)"', moiwa)},
    }


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    index = json.loads(INDEX.read_text("utf-8")) if INDEX.exists() else {}
    for name, url in urls().items():
        try:
            request = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
            data = urllib.request.urlopen(request, timeout=60).read()
            path = OUT / f"{name}-{hashlib.sha256(data).hexdigest()[:8]}.webp"
            if not path.exists():
                image = Image.open(io.BytesIO(data))
                image = image.convert("RGBA" if image.mode in ("RGBA", "LA", "P") else "RGB")
                image.save(path, quality=72 if url.endswith(".jpg") else 80, method=6)
                for old in OUT.glob(f"{name}-*.webp"):
                    if old != path:
                        old.unlink()
            index[url] = f"assets/mirror/{path.name}"
            print(name, len(data) // 1024, "KB ->", path.stat().st_size // 1024, "KB")
        except Exception as error:  # one resort being down must not stop the rest
            print(f"::warning::{name}: {error}")
    INDEX.write_text(json.dumps(index, indent=2) + "\n", "utf-8")


if __name__ == "__main__":
    main()
