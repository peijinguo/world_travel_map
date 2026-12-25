"""Shared by the build-*-3d.py scripts: the data behind a resort's 3D trail map
(SkiScene3D.jsx). Heights: GSI elevation tiles. Runs and lifts:
public/ski-map/japan-ski.geojson (OpenStreetMap).
"""
import io, json, math, urllib.error, urllib.request
from PIL import Image, ImageDraw

M_LAT = 111130
tiles = {}


def height(lon, lat, z=14, sea=None):
    n = 2 ** z
    x = (lon + 180) / 360 * n - 0.5 / 256
    y = (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n - 0.5 / 256

    def pixel(px, py):
        key = (z, px // 256, py // 256)
        if key not in tiles:
            url = f"https://cyberjapandata.gsi.go.jp/xyz/dem_png/{z}/{key[1]}/{key[2]}.png"
            try:
                raw = urllib.request.urlopen(url).read()
                tiles[key] = Image.open(io.BytesIO(raw)).convert("RGB")
            except urllib.error.HTTPError as error:
                # Open sea has no tile at all.
                if error.code != 404 or sea is None:
                    raise
                tiles[key] = Image.new("RGB", (256, 256), (128, 0, 0))
        r, g, b = tiles[key].getpixel((px % 256, py % 256))
        v = r * 65536 + g * 256 + b
        if v == 2 ** 23:
            if sea is not None:
                return sea
            raise ValueError("no elevation data here")
        return (v if v < 2 ** 23 else v - 2 ** 24) * 0.01

    fx, fy = x * 256, y * 256
    ix, iy = int(fx), int(fy)
    tx, ty = fx - ix, fy - iy
    top = pixel(ix, iy) * (1 - tx) + pixel(ix + 1, iy) * tx
    low = pixel(ix, iy + 1) * (1 - tx) + pixel(ix + 1, iy + 1) * tx
    return top * (1 - ty) + low * ty


class Hill:
    """The area modelled, and the window any tracing was made in."""

    def __init__(self, west, east, south, north, trace=None):
        self.west, self.east, self.south, self.north, self.trace = west, east, south, north, trace
        self.m_lon = 111320 * math.cos(math.radians((south + north) / 2))
        self.width = (east - west) * self.m_lon
        self.depth = (north - south) * M_LAT

    def metres(self, point):
        """[lon, lat] -> [east, south] in metres from the north-west corner."""
        return [round((point[0] - self.west) * self.m_lon, 1), round((self.north - point[1]) * M_LAT, 1)]

    def traced(self, x, y):
        x0, x1, y0, y1, w, h = self.trace
        return self.metres([x0 + x / w * (x1 - x0), y1 - y / h * (y1 - y0)])

    def path(self, lines):
        """Joins OSM lines that follow one another into one, in metres."""
        out = []
        for line in lines:
            out += [self.metres(p) for p in line][1 if out else 0:]
        return out

    def finder(self, centre, reach=(0.015, 0.012)):
        """segment(start, end): the OSM line running from about start to about end."""
        with open("public/ski-map/japan-ski.geojson", encoding="utf-8") as f:
            features = json.load(f)["features"]
        local = [f["geometry"]["coordinates"] for f in features if f["geometry"]["type"] == "LineString"
                 and abs(f["geometry"]["coordinates"][0][0] - centre[0]) < reach[0]
                 and abs(f["geometry"]["coordinates"][0][1] - centre[1]) < reach[1]]

        def close(a, b):
            return math.dist(self.metres(a), self.metres(b)) < 8

        def segment(start, end):
            for line in local:
                if close(line[0], start) and close(line[-1], end):
                    return line
            raise ValueError(f"OSM line not found: {start} -> {end}; check the geometry")
        return segment

    def layer(self, west, east, south, north, step, z):
        """A coarser sheet of country around the hill, placed in the same metres."""
        x, y = self.metres([west, north])
        w, d = (east - west) * self.m_lon, (north - south) * M_LAT
        across, down = int(w // step) + 1, int(d // step) + 1
        values = [round(height(west + (east - west) * c / (across - 1), north - (north - south) * r / (down - 1), z, sea=0.0) * 10)
                  for r in range(down) for c in range(across)]
        return {"x": x, "z": y, "width": round(w, 1), "depth": round(d, 1), "cols": across, "rows": down, "heights": values}

    def mask(self, name, clearings, strokes, roads, parking):
        """Where no trees grow. Red: cleared snow. Green: roads. 2 m per pixel.

        clearings: polygons in metres; strokes: (points, width) of cleared
        corridors; roads: (points, width); parking: polygons. All in metres."""
        scale = 2
        size = (round(self.width / scale), round(self.depth / scale))
        cleared, road = Image.new("L", size), Image.new("L", size)
        draw, over = ImageDraw.Draw(cleared), ImageDraw.Draw(road)

        def pix(p):
            return (p[0] / scale, p[1] / scale)

        def stroke(d, points, width):
            pts = [pix(p) for p in points]
            w = width / scale
            d.line(pts, fill=255, width=round(w), joint="curve")
            for x, y in pts:
                d.ellipse([x - w / 2, y - w / 2, x + w / 2, y + w / 2], fill=255)

        for polygon in clearings:
            draw.polygon([pix(p) for p in polygon], fill=255)
        for points, width in strokes:
            stroke(draw, points, width)
        for points, width in roads:
            stroke(over, points, width + 3)
        for polygon in parking:
            over.polygon([pix(p) for p in polygon], fill=255)
        Image.merge("RGB", (cleared, road, Image.new("L", size))).save(f"public/ski-map/{name}-3d-mask.png")

    def save(self, name, step, around, far, **parts):
        """Samples the heights every step metres and writes everything out.

        around, far: (west, east, south, north, step, zoom) of the country."""
        cols, rows = int(self.width // step) + 1, int(self.depth // step) + 1
        heights = [
            round(height(self.west + (self.east - self.west) * c / (cols - 1), self.north - (self.north - self.south) * r / (rows - 1)) * 10)
            for r in range(rows) for c in range(cols)
        ]
        data = {"width": round(self.width, 1), "depth": round(self.depth, 1), "cols": cols, "rows": rows,
                "heights": heights, "around": self.layer(*around), "far": self.layer(*far), **parts}
        with open(f"public/ski-map/{name}-3d.json", "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False, separators=(",", ":"))
        print(cols, rows, min(heights) / 10, max(heights) / 10)


# ---- Helpers for the later resorts, which share one way of putting a hill together.

def line(start, end):
    """The OSM line running from about start to about end, as [lon, lat] points."""
    with open("public/ski-map/japan-ski.geojson", encoding="utf-8") as f:
        features = json.load(f)["features"]

    def close(a, b):
        return math.dist((a[0] * 111320 * math.cos(math.radians(a[1])), a[1] * M_LAT),
                         (b[0] * 111320 * math.cos(math.radians(b[1])), b[1] * M_LAT)) < 8
    for feature in features:
        c = feature["geometry"]["coordinates"]
        if feature["geometry"]["type"] == "LineString" and close(c[0], start) and close(c[-1], end):
            return c
    raise ValueError(f"OSM line not found: {start} -> {end}; check the geometry")


def centre(points):
    return [round(sum(p[0] for p in points) / len(points), 1), round(sum(p[1] for p in points) / len(points), 1)]


def beside(points, every, off):
    """Spots every so many metres along a line, off to one side of it."""
    spots, carried = [], every / 2
    for (ax, az), (bx, bz) in zip(points, points[1:]):
        long = math.hypot(bx - ax, bz - az)
        while long and carried < long:
            t = carried / long
            spots.append([round(ax + (bx - ax) * t - (bz - az) / long * off, 1),
                          round(az + (bz - az) * t + (bx - ax) / long * off, 1)])
            carried += every
        carried -= long
    return spots


def view(hill, lifts, foot, distance):
    """Look up the hill: from the side the lifts start on. lifts run bottom to top."""
    low, high = centre([l["points"][0] for l in lifts]), centre([l["points"][-1] for l in lifts])
    spacing = max(13, round(math.sqrt(hill.width * hill.depth / 19000)))
    return {"heading": round(math.degrees(math.atan2(low[0] - high[0], low[1] - high[1]))), "foot": foot,
            "footDistance": distance, "spacing": spacing, "mesh": max(13, spacing - 2)}


def finish(hill, name, runs, lifts, clearings=(), **parts):
    """Writes the mask and the data. All coordinates in metres."""
    strokes = [(r["points"], max(r["width"] * 1.4, 36)) for r in runs]
    strokes += [(l["points"], 22) for l in lifts]
    parts.setdefault("roads", [])
    parts.setdefault("parking", [])
    for key in ("buildings", "carpets", "huts", "areas", "places", "lamps", "bells", "towers"):
        parts.setdefault(key, [])
    # Open ground round every building, or the woods hide it.
    clearings = list(clearings)
    for points in [b["points"] for b in parts["buildings"]] + [[h["at"]] for h in parts["huts"]]:
        xs, zs = [p[0] for p in points], [p[1] for p in points]
        clearings.append([[min(xs) - 16, min(zs) - 16], [max(xs) + 16, min(zs) - 16], [max(xs) + 16, max(zs) + 24], [min(xs) - 16, max(zs) + 24]])
    hill.mask(name, clearings, strokes, [(r["points"], r["width"]) for r in parts["roads"]], parts["parking"])
    w, e, s, n = hill.west, hill.east, hill.south, hill.north
    mid_lon, mid_lat = (w + e) / 2, (s + n) / 2
    hill.save(name, 8, around=(w - 0.022, e + 0.022, s - 0.02, n + 0.02, 62, 14),
              far=(mid_lon - 0.14, mid_lon + 0.14, mid_lat - 0.12, mid_lat + 0.12, 230, 11),
              runs=runs, lifts=lifts, **parts)


def run(hill, course, level, width, lines, label=None, **extra):
    return {"course": course, "level": level, "width": width, "points": hill.path(lines),
            **({"label": label} if label else {}), **extra}


def lift(hill, name, kind, start, end):
    return {"name": name, "kind": kind, "points": hill.path([line(start, end)])}
