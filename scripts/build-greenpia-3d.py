"""Builds the data behind the Greenpia Onuma 3D trail map (SkiScene3D.jsx).

Heights: GSI elevation tiles. Runs and lifts: public/ski-map/japan-ski.geojson
(OpenStreetMap). Cleared ground and buildings were traced by hand over GSI
aerial photos. Run by hand: python3 scripts/build-greenpia-3d.py
"""
import io, json, math, urllib.error, urllib.request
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


def layer(west, east, south, north, step, z):
    """A coarser sheet of country around the hill, placed in the same metres."""
    x, y = metres([west, north])
    w, d = (east - west) * M_LON, (north - south) * M_LAT
    across, down = int(w // step) + 1, int(d // step) + 1
    values = [round(height(west + (east - west) * c / (across - 1), north - (north - south) * r / (down - 1), z, sea=0.0) * 10)
              for r in range(down) for c in range(across)]
    return {"x": x, "z": y, "width": round(w, 1), "depth": round(d, 1), "cols": across, "rows": down, "heights": values}


# The country round about, and the mountains on the horizon.
around = layer(WEST - 0.02, EAST + 0.02, SOUTH - 0.022, NORTH + 0.022, 60, 14)
far = layer(140.46, 140.74, 41.93, 42.17, 230, 11)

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
    # from コスミック down to the foot of パノラマ). Drawn dashed.
    {"course": "超上級者コース", "level": "expert", "width": 20, "label": 0.5, "dashed": True,
     "points": [traced(*p) for p in [(284, 375), (325, 392), (362, 430), (385, 475), (401, 518)]]},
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
# Roads and parking as OpenStreetMap has them (lon, lat), checked over the
# aerial photos. Each road with its width in metres.
ACCESS_ROAD = [[140.597506,42.003623],[140.597716,42.003563],[140.597885,42.003526],[140.59811,42.00349],[140.598279,42.003469],[140.598448,42.003443],[140.598616,42.003403],[140.598743,42.003362],[140.598873,42.003312],[140.599035,42.003242],[140.59913,42.003205],[140.599214,42.003179],[140.599302,42.003171],[140.599383,42.003171],[140.599457,42.003179],[140.59953,42.003192],[140.599667,42.003226],[140.601337,42.003717],[140.60146,42.003746],[140.60152,42.003751],[140.601583,42.003743],[140.601629,42.003726],[140.601655,42.003701],[140.601674,42.003674],[140.60168,42.003642],[140.601611,42.003248],[140.601594,42.003147],[140.601595,42.00312],[140.601601,42.003095],[140.601609,42.003069],[140.601634,42.003034],[140.601662,42.003009],[140.601699,42.002989],[140.601741,42.002971],[140.602342,42.002809],[140.60237,42.002794],[140.602389,42.00278],[140.6024,42.002762],[140.602414,42.002692],[140.602425,42.002574],[140.602435,42.002091],[140.602443,42.002022]]
STREET = [[140.596994,41.999824],[140.597168,41.999891],[140.597327,41.999951],[140.597598,42.00005],[140.597923,42.000182],[140.59824,42.000319],[140.598561,42.00048],[140.598794,42.000601],[140.599956,42.001248],[140.60016,42.001362],[140.600326,42.001461],[140.600597,42.001583],[140.600728,42.001632],[140.600832,42.001668],[140.600965,42.001716],[140.60109,42.001754],[140.60132,42.001821],[140.601483,42.00186],[140.601646,42.0019],[140.601826,42.001933],[140.602034,42.00197],[140.602305,42.002002],[140.602353,42.002008],[140.602443,42.002022],[140.602578,42.002043],[140.603009,42.002109],[140.603256,42.002162],[140.603389,42.002196],[140.603568,42.002234],[140.603743,42.002285],[140.60381,42.002312],[140.604071,42.00242],[140.604254,42.002505],[140.604461,42.002611],[140.604617,42.002703],[140.604737,42.002771],[140.604956,42.002924],[140.605057,42.002995],[140.605143,42.003054],[140.605594,42.003401],[140.606067,42.003748],[140.60629,42.00388],[140.606409,42.003952],[140.606541,42.004018],[140.606645,42.004067],[140.606747,42.004104]]
ROADS = [(ACCESS_ROAD, 6), (STREET, 9)]
PARKING = [[[140.606181,42.003627],[140.60649,42.003491],[140.606676,42.003264],[140.605852,42.002633],[140.605298,42.002662],[140.604995,42.002556],[140.604953,42.002532],[140.604938,42.002491],[140.604938,42.002455],[140.604942,42.002403],[140.604503,42.002197],[140.604582,42.002088],[140.60439,42.002],[140.604515,42.001823],[140.604285,42.001717],[140.603981,42.002114],[140.603874,42.002254],[140.604005,42.002306],[140.604115,42.002348],[140.604202,42.002388],[140.604364,42.002451],[140.604603,42.002579],[140.604703,42.002634],[140.604819,42.002703],[140.605034,42.002843],[140.605197,42.002951],[140.605272,42.0029],[140.605391,42.002819],[140.60543,42.002844],[140.605318,42.002938]],[[140.602881,42.00197],[140.603591,42.002063],[140.603595,42.001973],[140.603597,42.001937],[140.603601,42.001895],[140.603601,42.001849],[140.603599,42.001812],[140.603589,42.001768],[140.603576,42.001725],[140.603544,42.001666],[140.603504,42.001614],[140.603462,42.001572],[140.603431,42.001543],[140.603378,42.001494],[140.603336,42.001462],[140.603246,42.001419],[140.603166,42.001377],[140.60311,42.001349],[140.60306,42.001332],[140.602991,42.001313],[140.602913,42.001301],[140.602848,42.001295],[140.602732,42.001816],[140.602775,42.001823],[140.602815,42.001828],[140.602835,42.001834],[140.602854,42.001845],[140.602866,42.001856],[140.602881,42.001873],[140.602888,42.001899],[140.602886,42.001924]],[[140.597427,42.003386],[140.597643,42.003376],[140.597643,42.003184],[140.597798,42.003182],[140.597798,42.00315],[140.597863,42.003153],[140.597872,42.002986],[140.597798,42.002984],[140.597803,42.002934],[140.597412,42.002933]]]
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
]
# Little cabins (all seen in the aerial photos): traced spot, width, depth, roof.
# The lift boarding hut at the foot, the one by 第2リフト's lower station and the
# one at the summit.
HUTS = [
    ((981,1176), 13, 10, "#b5372b"),
    ((376,681), 14, 10, "#f7fafd"),
    ((125,229), 12, 10, "#f7fafd"),
]
# The two free snow escalators, one above the other as the official map draws
# them: 第1 (24 m) below, 第2 (27 m) above and a little to its left.
# Each: traced foot, traced head (both heading up the hill), length in m.
CARPETS = [((967,1240), (956,1219), 24), ((945,1214), (933,1190), 27)]
# The line the official map draws between the sledding and the skiers.
ROPES = [[(921,1189), (931,1218)]]
# Painted areas: outline, colour. Order across the slope foot, west to east, as
# on the official map: キッズコース, そり, rope, ski/board, carpets, kids' slope.
AREAS = [
    ([(872,1163),(889,1160),(895,1180),(878,1185)], "#ffe39a"),  # キッズコース
    ([(995,1103),(1018,1092),(1040,1100),(1048,1122),(1030,1138),(1003,1130)], "#f0a9cc"),  # 持ち込み用そり
]
# The two little slopes side by side under the woods (そりゲレンデ and
# スキー・スノボ): snow to slide down, the line above running between them.
LANES = [
    [(916,1176), (901.5,1181), (924,1227), (932,1224)],
    [(918,1175), (926,1172), (942,1220), (935,1223)],
]
# Names on the map: traced spot, label, metres above ground, priority.
PLACES = [
    ((962,1229), "第1魔毯 24 m", 5, 3),
    ((939,1201), "第2魔毯 27 m", 5, 3),
    ((991,1252), "免費休息室", 16, 3),
    ((975,1203), "兒童雪道", 4, 3),
    ((934,1190), "雙板・單板滑道", 3, 3),
    ((910,1214), "雪橇滑道", 3, 3),
    ((882,1171), "兒童闖關區", 4, 4),
    ((962,1270), "雪票・租借・雪校", 18, 3),
    ((897,1262), "餐廳もりもり", 16, 4),
    ((860,1420), "飯店", 40, 4),
    ((987,1335), "停車場", 8, 5),
    ((1165,1200), "停車場", 8, 5),
    ((1022,1115), "自備雪橇區", 6, 4),
]

# Where no trees grow. Red: cleared snow. Green: roads. 2 m per pixel.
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
    # Cut wider than the run itself, so it reads as a corridor from far off.
    stroke(draw, run["points"], run["width"] * 1.4)
for lift in lifts:
    stroke(draw, lift["points"], 26)
roads = ImageDraw.Draw(road)
for line, width in ROADS:
    stroke(roads, [metres(p) for p in line], width + 3)
for polygon in PARKING:
    roads.polygon([pix(metres(p)) for p in polygon], fill=255)
Image.merge("RGB", (cleared, road, Image.new("L", size))).save("public/ski-map/greenpia-3d-mask.png")

buildings = [{"points": [traced(*p) for p in outline], "height": h, "wall": wall, "roof": roof}
             for outline, h, wall, roof in BUILDINGS]
carpets = []
for low, high, length in CARPETS:
    start, end = traced(*low), traced(*high)
    run_m = math.dist(start, end)
    carpets.append([start, [round(start[i] + (end[i] - start[i]) / run_m * length, 1) for i in (0, 1)]])
ropes = [[traced(*p) for p in rope] for rope in ROPES]
road_lines = [{"points": [metres(p) for p in line], "width": width} for line, width in ROADS]
parking = [[metres(p) for p in polygon] for polygon in PARKING]
huts = [{"at": traced(*at), "width": w, "depth": d, "roof": roof} for at, w, d, roof in HUTS]
areas = [{"points": [traced(*p) for p in outline], "color": color} for outline, color in AREAS]
areas += [{"points": [traced(*p) for p in outline], "lane": True} for outline in LANES]
places = [{"at": traced(*at), "name": name, "up": up, "priority": priority} for at, name, up, priority in PLACES]
with open("public/ski-map/greenpia-3d.json", "w", encoding="utf-8") as f:
    json.dump({"width": round(width_m, 1), "depth": round(depth_m, 1), "cols": cols, "rows": rows,
               "heights": heights, "around": around, "far": far, "runs": runs, "lifts": lifts, "buildings": buildings,
               "carpets": carpets, "ropes": ropes, "roads": road_lines, "parking": parking, "huts": huts, "areas": areas, "places": places},
              f, ensure_ascii=False, separators=(",", ":"))
print(cols, rows, min(heights) / 10, max(heights) / 10)
