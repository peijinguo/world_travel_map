"""Builds the data behind the Greenpia Onuma 3D trail map (SkiScene3D.jsx).

Heights: GSI elevation tiles. Runs and lifts: public/ski-map/japan-ski.geojson
(OpenStreetMap). Cleared ground and buildings were traced by hand over GSI
aerial photos. Run by hand: python3 scripts/build-greenpia-3d.py
"""
import io, json, math, urllib.request
from PIL import Image, ImageDraw

# The area modelled, and the window the tracing below was made in (1 px ~ 1 m).
WEST, EAST, SOUTH, NORTH = 140.588, 140.608, 41.999, 42.0165
TRACE = (140.5915, 140.6045, 42.002, 42.0135, 1100, 1300)
M_LON = 111320 * math.cos(math.radians((SOUTH + NORTH) / 2))
M_LAT = 111130
width_m, depth_m = (EAST - WEST) * M_LON, (NORTH - SOUTH) * M_LAT


def metres(point):
    """[lon, lat] -> [east, south] in metres from the north-west corner."""
    return [round((point[0] - WEST) * M_LON, 1), round((NORTH - point[1]) * M_LAT, 1)]


def traced(x, y):
    x0, x1, y0, y1, w, h = TRACE
    return metres([x0 + x / w * (x1 - x0), y1 - y / h * (y1 - y0)])


tiles = {}


def height(lon, lat, z=14):
    n = 2 ** z
    x = (lon + 180) / 360 * n - 0.5 / 256
    y = (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n - 0.5 / 256

    def pixel(px, py):
        key = (px // 256, py // 256)
        if key not in tiles:
            url = f"https://cyberjapandata.gsi.go.jp/xyz/dem_png/{z}/{key[0]}/{key[1]}.png"
            tiles[key] = Image.open(io.BytesIO(urllib.request.urlopen(url).read())).convert("RGB")
        r, g, b = tiles[key].getpixel((px % 256, py % 256))
        v = r * 65536 + g * 256 + b
        if v == 2 ** 23:
            raise ValueError("no elevation data here")
        return (v if v < 2 ** 23 else v - 2 ** 24) * 0.01

    fx, fy = x * 256, y * 256
    ix, iy = int(fx), int(fy)
    tx, ty = fx - ix, fy - iy
    top = pixel(ix, iy) * (1 - tx) + pixel(ix + 1, iy) * tx
    low = pixel(ix, iy + 1) * (1 - tx) + pixel(ix + 1, iy + 1) * tx
    return top * (1 - ty) + low * ty


STEP = 8
cols, rows = int(width_m // STEP) + 1, int(depth_m // STEP) + 1
heights = [
    round(height(WEST + (EAST - WEST) * c / (cols - 1), NORTH - (NORTH - SOUTH) * r / (rows - 1)) * 10)
    for r in range(rows) for c in range(cols)
]

with open("public/ski-map/japan-ski.geojson", encoding="utf-8") as f:
    features = json.load(f)["features"]


def near(point):
    return abs(point[0] - 140.598) < 0.015 and abs(point[1] - 42.008) < 0.012


local = [f for f in features if f["geometry"]["type"] == "LineString" and near(f["geometry"]["coordinates"][0])]


def segment(start, end):
    """The OSM line running from about start to about end."""
    def close(a, b):
        return math.dist(metres(a), metres(b)) < 8
    for f in local:
        line = f["geometry"]["coordinates"]
        if close(line[0], start) and close(line[-1], end):
            return line
    raise ValueError(f"OSM line not found: {start} -> {end}; check the geometry")


def split(line, *nodes):
    cuts = [min(range(len(line)), key=lambda i: math.dist(metres(line[i]), metres(n))) for n in nodes]
    edges = [0, *cuts, len(line) - 1]
    return [line[a:b + 1] for a, b in zip(edges, edges[1:])]


skyway = segment([140.59636, 42.01243], [140.59789, 42.01187])
skier_top = segment([140.59333, 42.01109], [140.59555, 42.01208])
inner = segment([140.59555, 42.01208], [140.59719, 42.01053])
outer = segment([140.59555, 42.01208], [140.59608, 42.00754])
outer_top, outer_far, outer_join, outer_low = split(outer, skyway[0], skyway[-1], inner[-1])
family = [
    segment([140.59668, 42.00688], [140.59499, 42.00306]),
    segment([140.59499, 42.00306], [140.59751, 42.00362]),
    segment([140.59751, 42.00362], [140.60163, 42.00373]),
    segment([140.60163, 42.00373], [140.60299, 42.00307]),
]


def path(lines):
    out = []
    for line in lines:
        out += [metres(p) for p in line][1 if out else 0:]
    return out


# level: easy (green), hard (red), expert (black). width: metres of cleared snow.
runs = [
    {"course": "ファミリーロード", "level": "easy", "width": 18, "label": 0.45, "points": path(family)},
    {"course": "ミルキーウェイ", "level": "easy", "width": 46, "label": 0.55, "points": path([segment([140.59668, 42.00688], [140.60299, 42.00307])])},
    {"course": "コスミックコース", "level": "hard", "width": 38, "label": 0.5, "points": path([segment([140.59357, 42.01119], [140.59606, 42.008])])},
    {"course": "パノラマコース", "level": "easy", "width": 36, "label": 0.6, "points": path([skier_top, inner])},
    {"course": "パノラマコース", "level": "easy", "width": 34, "points": path([outer_join, outer_low])},
    {"course": "ロマンスコース", "level": "easy", "width": 32, "label": 0.55, "points": path([outer_top, outer_far])},
    {"course": "スカイウェイ", "level": "hard", "width": 28, "label": 0.5, "points": path([skyway])},
    # Not in OpenStreetMap: placed by eye from the official map (about 200 m,
    # branching off コスミック and rejoining it). Drawn dashed.
    {"course": "超上級者コース", "level": "expert", "width": 20, "label": 0.5, "dashed": True,
     "points": [traced(*p) for p in [(250, 315), (285, 322), (312, 357), (327, 415), (340, 505)]]},
]
lifts = [
    {"name": "第 1 雙人吊椅", "points": path([segment([140.60299, 42.00307], [140.59668, 42.00688])])},
    {"name": "第 2 雙人吊椅", "points": path([segment([140.59608, 42.00754], [140.59333, 42.01109])])},
]

# Open ground, traced: the flats between the two lifts, the base, the summit
# and the wide lower half of ミルキーウェイ.
CLEARINGS = [
    [(225,665),(300,600),(345,560),(385,560),(430,650),(520,720),(470,750),(420,765),(370,760),(340,800),(300,900),(290,1000),(250,960),(235,880),(265,840),(225,760)],
    [(700,860),(800,935),(850,940),(900,1000),(985,1060),(1060,1050),(1100,1100),(1100,1300),(850,1300),(850,1190),(930,1190),(890,1110),(830,1075),(830,990),(780,950),(700,900)],
    [(110,235),(140,205),(230,190),(260,215),(225,250),(215,280),(175,300),(120,290),(80,270)],
    [(480,760),(510,735),(600,815),(700,860),(800,930),(860,950),(900,1010),(975,1140),(960,1180),(900,1120),(840,1050),(800,1000),(690,930),(580,850)],
    [(455,1140),(530,1135),(525,1200),(455,1215)],
    [(10,870),(95,885),(105,1000),(40,1010),(10,960)],
    [(30,1020),(140,1030),(165,1300),(30,1300)],
    [(970,580),(1040,570),(1045,720),(975,700)],
    [(880,440),(990,430),(1070,480),(940,490),(880,475)],
]
ROADS = [
    [(400,1260),(470,1108),(560,1140),(650,1168),(760,1128),(850,1100),(862,1140),(880,1195),(905,1222),(917,1290)],
    [(677,1343),(917,1297),(1035,1264),(1157,1190),(1270,1068)],
]
PARKING = [
    [(950,1293),(1024,1293),(1024,1380),(950,1380)],
    [(1058,1262),(1150,1162),(1270,1120),(1284,1135),(1180,1240),(1070,1330)],
]
# The snow around the foot of the lift, where the official map puts the kids'
# slope, the carpets and the sledding.
CLEARINGS.append([(862,1105),(975,1070),(1070,1070),(1060,1200),(1030,1232),(930,1232),(885,1205)])

# Buildings: OpenStreetMap footprints (traced px), height in m, walls, roof.
BUILDINGS = [
    # hotel
    ([(846,1342),(839,1348),(837,1345),(824,1355),(827,1359),(802,1380),(835,1419),(856,1403),(859,1406),(864,1403),(868,1408),(871,1406),(891,1433),(886,1437),(881,1431),(861,1445),(853,1434),(842,1441),(846,1447),(818,1469),(832,1485),(828,1490),(844,1507),(876,1483),(879,1486),(888,1478),(895,1486),(913,1470),(890,1442),(896,1437),(897,1439),(911,1429),(885,1396),(886,1395),(879,1386)], 26, "#eef0ec", "#3f8a70"),
    # centre house: tickets, rental, ski school
    ([(959,1264),(966,1275),(987,1271),(985,1258)], 9, "#f0e2cc", "#9a4a3c"),
    ([(954,1264),(957,1275),(940,1281),(936,1270)], 9, "#f0e2cc", "#9a4a3c"),
    # rest house
    ([(985,1247),(1012,1237),(1014,1242),(986,1252)], 7, "#dfe4ea", "#2f6fb5"),
    ([(992,1259),(1017,1250),(1019,1255),(994,1265)], 7, "#dfe4ea", "#2f6fb5"),
    # restaurant
    ([(872,1266),(879,1266),(879,1259),(887,1259),(888,1266),(890,1266),(891,1287),(872,1287)], 8, "#f0e2cc", "#6d7f8d"),
    ([(893,1255),(893,1284),(907,1284),(906,1266),(913,1266),(913,1238),(903,1238),(903,1255)], 8, "#f0e2cc", "#6d7f8d"),
    # lift hut at the foot, and the two huts up the hill
    ([(978,1166),(992,1174),(985,1185),(971,1177)], 6, "#b98a5a", "#b5372b"),
    ([(370,676),(384,678),(382,688),(368,686)], 4, "#b98a5a", "#9a4a3c"),
    ([(120,224),(130,224),(130,234),(120,234)], 4, "#b98a5a", "#9a4a3c"),
]
# The two free snow escalators (official: 第1 24 m, 第2 27 m), heading uphill.
CARPETS = [((933,1188), 24), ((921,1205), 27)]
UPHILL = (-0.78, -0.63)
# Painted areas: outline, colour.
AREAS = [
    ([(888,1170),(897,1167),(915,1196),(906,1201)], "#f3b7b2"),  # そりゲレンデ
    ([(873,1196),(893,1190),(905,1210),(887,1218)], "#ffe39a"),  # キッズコース
    ([(995,1103),(1018,1092),(1040,1100),(1048,1122),(1030,1138),(1003,1130)], "#f0a9cc"),  # 持ち込み用そり
]
# Names on the map: traced spot, label, metres above ground, priority.
PLACES = [
    ((991,1252), "無料休憩室", 16, 3),
    ((938,1196), "魔毯（2 條）", 8, 3),
    ((962,1270), "雪票・租借・雪校", 18, 3),
    ((897,1262), "餐廳もりもり", 16, 4),
    ((860,1420), "飯店", 40, 4),
    ((987,1335), "停車場", 8, 5),
    ((1165,1200), "停車場", 8, 5),
    ((885,1205), "兒童雪道", 4, 4),
    ((900,1175), "雪橇場", 4, 4),
    ((1022,1115), "自備雪橇區", 6, 4),
]

# Red: cleared snow. Green: road. 2 m per pixel.
MASK_SCALE = 2
size = (round(width_m / MASK_SCALE), round(depth_m / MASK_SCALE))
cleared, road = Image.new("L", size), Image.new("L", size)
draw = ImageDraw.Draw(cleared)


def pix(p):
    return (p[0] / MASK_SCALE, p[1] / MASK_SCALE)


def stroke(d, points, width):
    pts = [pix(p) for p in points]
    w = width / MASK_SCALE
    d.line(pts, fill=255, width=round(w), joint="curve")
    for x, y in pts:
        d.ellipse([x - w / 2, y - w / 2, x + w / 2, y + w / 2], fill=255)


for polygon in CLEARINGS:
    draw.polygon([pix(traced(*p)) for p in polygon], fill=255)
for run in runs:
    stroke(draw, run["points"], run["width"])
for lift in lifts:
    stroke(draw, lift["points"], 16)
roads = ImageDraw.Draw(road)
for line in ROADS:
    stroke(roads, [traced(*p) for p in line], 8)
for polygon in PARKING:
    roads.polygon([pix(traced(*p)) for p in polygon], fill=255)
Image.merge("RGB", (cleared, road, Image.new("L", size))).save("public/ski-map/greenpia-3d-mask.png")

buildings = [{"points": [traced(*p) for p in outline], "height": h, "wall": wall, "roof": roof}
             for outline, h, wall, roof in BUILDINGS]
carpets = []
for (x, y), length in CARPETS:
    start = traced(x, y)
    norm = math.hypot(*UPHILL)
    carpets.append([start, [round(start[0] + UPHILL[0] / norm * length, 1), round(start[1] + UPHILL[1] / norm * length, 1)]])
areas = [{"points": [traced(*p) for p in outline], "color": color} for outline, color in AREAS]
places = [{"at": traced(*at), "name": name, "up": up, "priority": priority} for at, name, up, priority in PLACES]
with open("public/ski-map/greenpia-3d.json", "w", encoding="utf-8") as f:
    json.dump({"width": round(width_m, 1), "depth": round(depth_m, 1), "cols": cols, "rows": rows,
               "heights": heights, "runs": runs, "lifts": lifts, "buildings": buildings,
               "carpets": carpets, "areas": areas, "places": places},
              f, ensure_ascii=False, separators=(",", ":"))
print(cols, rows, min(heights) / 10, max(heights) / 10)
