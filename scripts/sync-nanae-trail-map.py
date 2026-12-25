"""Refresh the Hakodate Nanae trail map from the official pamphlet PDF.

Runs daily from .github/workflows/sync-nanae-trail-map.yml. From the season's
opening day (営業期間 on https://hakodate-nanae.jp/gelande/#todays), it opens the
pamphlet PDF linked under ゲレンデマップ and, when the PDF has changed, cuts the
TRAIL MAP out of it in high resolution:

1. The small map image on the gelande page is used as a template to find the
   map's page and position inside the PDF.
2. That area is rendered at 300 dpi.
3. Anything printed over the map in the pamphlet only (logos, captions) is
   found by comparing with the web image and filled from it.

Needs: pip install pymupdf pillow numpy
"""

import hashlib
import io
import json
import re
import sys
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import urljoin

import numpy as np
import pymupdf
from PIL import Image, ImageFilter

PAGE_URL = "https://hakodate-nanae.jp/gelande/"
ROOT = Path(__file__).resolve().parent.parent
IMAGE_PATH = ROOT / "public/assets/hakodate-nanae-course-map.jpg"
STATE_PATH = ROOT / "src/data/nanaeTrailMap.json"
JST = timezone(timedelta(hours=9))


def fetch(url):
    request = urllib.request.Request(url, headers={"user-agent": "TravelMap-NanaeTrailMapSync/1.0"})
    with urllib.request.urlopen(request, timeout=30) as response:
        return response.read()


def gray(image, size):
    return np.asarray(image.convert("L").resize(size, Image.BILINEAR), dtype=np.float32)


def locate(page_image, template):
    """Find template (the web map) inside page_image; returns (x, y, w) as page fractions."""
    work_w = 240
    page = gray(page_image, (work_w, round(work_w * page_image.height / page_image.width)))
    aspect = template.height / template.width
    best = None
    for tw in range(work_w // 3, work_w + 1, 2):
        th = round(tw * aspect)
        if th > page.shape[0]:
            break
        t = gray(template, (tw, th))
        for y in range(0, page.shape[0] - th + 1, 2):
            for x in range(0, work_w - tw + 1, 2):
                score = np.abs(page[y:y + th, x:x + tw] - t).mean()
                if best is None or score < best[0]:
                    best = (score, x, y, tw)
    score, x, y, tw = best
    # Refine at a finer scale around the coarse hit.
    work_w2 = 900
    k = work_w2 / work_w
    page2 = gray(page_image, (work_w2, round(work_w2 * page_image.height / page_image.width)))
    best2 = None
    for tw2 in range(round((tw - 3) * k), round((tw + 3) * k) + 1):
        th2 = round(tw2 * aspect)
        t = gray(template, (tw2, th2))[::3, ::3]
        for y2 in range(max(0, round((y - 3) * k)), round((y + 3) * k) + 1):
            for x2 in range(max(0, round((x - 3) * k)), round((x + 3) * k) + 1):
                region = page2[y2:y2 + th2, x2:x2 + tw2]
                if region.shape != (th2, tw2):
                    continue
                s = np.abs(region[::3, ::3] - t).mean()
                if best2 is None or s < best2[0]:
                    best2 = (s, x2, y2, tw2)
    s, x2, y2, tw2 = best2
    return s, x2 / work_w2, y2 / page2.shape[0], tw2 / work_w2


def build_map(pdf_bytes, web_map):
    doc = pymupdf.open(stream=pdf_bytes, filetype="pdf")
    best = None
    for index, page in enumerate(doc):
        preview = page.get_pixmap(dpi=60)
        image = Image.open(io.BytesIO(preview.tobytes("png"))).convert("RGB")
        score, fx, fy, fw = locate(image, web_map)
        if best is None or score < best[0]:
            best = (score, index, fx, fy, fw)
    score, index, fx, fy, fw = best
    if score > 40:
        raise RuntimeError(f"PDF 裡找不到雪道圖（差異 {score:.1f}）")

    page = doc[index]
    rect = page.rect
    aspect = web_map.height / web_map.width
    clip = pymupdf.Rect(
        rect.x0 + fx * rect.width,
        rect.y0 + fy * rect.height,
        rect.x0 + (fx + fw) * rect.width,
        rect.y0 + fy * rect.height + fw * rect.width * aspect,
    ) & rect
    pix = page.get_pixmap(dpi=300, clip=clip)
    big = Image.open(io.BytesIO(pix.tobytes("png"))).convert("RGB")

    # Fill areas that differ from the web image (pamphlet-only overlays).
    upscaled = web_map.convert("RGB").resize(big.size, Image.LANCZOS)
    small = (web_map.width, web_map.height)
    diff = np.abs(gray(big, small) - gray(web_map, small))
    diff = np.asarray(Image.fromarray(diff.astype(np.uint8)).filter(ImageFilter.BoxBlur(4)))
    mask_small = Image.fromarray(((diff > 28) * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(9))
    mask = mask_small.resize(big.size, Image.BILINEAR).filter(ImageFilter.GaussianBlur(6))
    covered = np.asarray(mask_small).mean() / 255
    if covered > 0.25:
        raise RuntimeError(f"PDF 與官網雪道圖差異過大（{covered:.0%}），可能不是同一張圖")
    big.paste(upscaled, (0, 0), mask)
    return big, index + 1, covered


def main():
    html = fetch(PAGE_URL).decode("utf-8", "replace")
    season = re.search(r"営業期間</td>\s*<td>\s*(\d{4})/(\d{1,2})/(\d{1,2})", html)
    pdf_link = re.search(r'href="([^"]+\.pdf)"[^>]*>\s*パンフレット', html)
    map_link = re.search(r'id="map".*?<img[^>]+src="([^"]+)"', html, re.S)
    if not (season and pdf_link and map_link):
        raise RuntimeError("官網找不到營業期間、パンフレット PDF 或雪道圖")

    opening = datetime(*map(int, season.groups()), tzinfo=JST).date()
    today = datetime.now(JST).date()
    if today < opening:
        print(f"還沒到開幕日 {opening}，先不更新雪道圖。")
        return

    pdf_url = urljoin(PAGE_URL, pdf_link.group(1))
    pdf_bytes = fetch(pdf_url)
    digest = hashlib.sha256(pdf_bytes).hexdigest()
    state = json.loads(STATE_PATH.read_text("utf-8")) if STATE_PATH.exists() else {}
    if state.get("pdfSha256") == digest and "--force" not in sys.argv:
        print("官網 PDF 沒有變動，雪道圖維持不變。")
        return

    web_map = Image.open(io.BytesIO(fetch(urljoin(PAGE_URL, map_link.group(1))))).convert("RGB")
    image, page_number, covered = build_map(pdf_bytes, web_map)
    image.save(IMAGE_PATH, quality=86)
    image.save(IMAGE_PATH.with_suffix(".webp"), quality=80, method=6)  # what the page loads
    STATE_PATH.write_text(json.dumps({
        "pdfUrl": pdf_url,
        "pdfSha256": digest,
        "page": page_number,
        "seasonOpening": opening.isoformat(),
        "updatedAt": datetime.now(JST).strftime("%Y-%m-%d %H:%M"),
    }, ensure_ascii=False, indent=2) + "\n", "utf-8")
    print(f"已從 {pdf_url} 第 {page_number} 頁更新雪道圖 {image.size}（補上 {covered:.1%} 疊字區）。")


if __name__ == "__main__":
    main()
