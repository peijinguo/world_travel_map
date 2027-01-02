"""旭川 伊ノ沢市民スキー場. There is no official trail map and nothing in
OpenStreetMap, so the slope is traced off the GSI aerial photo (the clearing
above the lodge), checked against the operator's photos and text
(asahikawa-dpc.co.jp/4ski: seen from the lodge, the test slope is left of the
rope tow and the wide family snow right of it) and a video from the top
(youtu.be/dEztu2QbKRE: one tow, orange nets on both sides, the town below).
The lodge and parking are read off the photos and are the least certain part.
The town's houses and streets are OpenStreetMap's.
Run: python3 scripts/build-inosawa-3d.py
"""
import json, math, urllib.parse, urllib.request
from ski3d import Hill, centre, finish, view

hill = Hill(142.3291, 142.3370, 43.7449, 43.7501,
            trace=(142.329254, 142.334747, 43.746297, 43.750265, 1024, 1024))  # the photo traced on
traced = lambda pts: [hill.traced(*p) for p in pts]
clearing = traced([(515, 410), (650, 375), (700, 385), (790, 440), (830, 480), (870, 530), (895, 590), (890, 630),
                   (840, 670), (800, 720), (790, 760), (730, 820), (680, 870), (620, 930), (560, 990), (480, 990),
                   (420, 940), (390, 900), (350, 880), (300, 850), (240, 800), (200, 760), (210, 710), (300, 690),
                   (310, 630), (370, 600), (440, 540), (500, 480)])
# Below the slope is town, not woods.
streets_side = traced([(515, 410), (380, 260), (270, 100), (280, -80), (1200, -80), (1200, 640), (895, 590),
                       (830, 480), (790, 440), (700, 385), (650, 375)])
runs = [
    {"course": "親子緩坡區", "level": "blue", "width": 70, "label": 0.55,
     "points": traced([(450, 900), (455, 790), (540, 650), (640, 540), (780, 500)])},
    {"course": "基礎練習・檢定區", "level": "blue", "width": 55, "label": 0.45,
     "points": traced([(525, 945), (640, 865), (745, 755), (825, 650), (855, 590)])},
]
lifts = [{"name": "拖繩", "kind": "rope", "points": traced([(862, 558), (482, 922)])}]


def aside(line, off, start=0.05, end=0.95):
    """A stretch of a straight line, moved off to one side."""
    (ax, az), (bx, bz) = line
    long = math.hypot(bx - ax, bz - az)
    ox, oz = -(bz - az) / long * off, (bx - ax) / long * off
    return [[round(ax + (bx - ax) * t + ox, 1), round(az + (bz - az) * t + oz, 1)] for t in (start, end)]


nets = [aside(lifts[0]["points"], off) for off in (-7, 7)]
lodge = {"points": traced([(884, 505), (906, 501), (930, 576), (909, 582)]), "height": 7, "wall": "#b9a58c", "roof": "#7c4038"}
parking = [traced([(762, 398), (848, 396), (864, 440), (800, 448)])]
places = [{"at": centre(lodge["points"]), "name": "ロッジ", "up": 16, "priority": 3},
          {"at": centre(parking[0]), "name": "停車場", "up": 8, "priority": 4}]


def osm(south, west, north, east):
    query = f'[out:json];(way["building"]({south},{west},{north},{east});way["highway"]({south},{west},{north},{east}););out geom;'
    # overpass-api.de often refuses; this mirror answers.
    request = urllib.request.Request("https://maps.mail.ru/osm/tools/overpass/api/interpreter",
                                     urllib.parse.urlencode({"data": query}).encode(), {"User-Agent": "ski-map-builder"})
    return json.load(urllib.request.urlopen(request, timeout=60))["elements"]


def block(points):
    """A footprint as a box: centre, length, breadth and the turn of its longest wall."""
    edges = list(zip(points, points[1:]))
    (ax, az), (bx, bz) = max(edges, key=lambda e: math.dist(*e))
    turn = math.atan2(bz - az, bx - ax)
    c, s = math.cos(turn), math.sin(turn)
    u = [x * c + z * s for x, z in points]
    v = [z * c - x * s for x, z in points]
    mu, mv = (min(u) + max(u)) / 2, (min(v) + max(v)) / 2
    return [round(mu * c - mv * s, 1), round(mu * s + mv * c, 1), round(max(u) - min(u), 1), round(max(v) - min(v), 1), round(turn, 2)]


middle = hill.metres([142.3328, 43.7480])
town, roads = [], []
for way in osm(43.7440, 142.3250, 43.7560, 142.3440):
    points = [hill.metres([p["lon"], p["lat"]]) for p in way["geometry"]]
    if "building" in way["tags"]:
        if math.dist(centre(points), middle) < 850 and math.dist(centre(points), centre(lodge["points"])) > 30:
            town.append(block(points))
    elif way["tags"]["highway"] in ("primary", "secondary", "tertiary", "residential", "unclassified") \
            and math.dist(centre(points), middle) < 700:
        roads.append({"points": points, "width": 12 if way["tags"]["highway"] in ("primary", "secondary") else 7})

finish(hill, "inosawa", runs, lifts, clearings=[clearing, streets_side], buildings=[lodge], parking=parking,
       roads=roads, town=town, nets=nets, places=places,
       view={**view(hill, lifts, centre(lodge["points"]), 220), "near": 300, "polar": 52,
             # The runs face north-east: lit from there, or the whole hill lies in shade.
             "sun": [0.75, 0.55, -0.3]})
print(len(town), "houses", len(roads), "streets")
