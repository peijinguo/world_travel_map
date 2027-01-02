"""當麻町 当麻山スキー場. No official trail map: the rope tow and the slope's
outline are OpenStreetMap's, checked on the GSI aerial photo, with the lodge,
parking and netting read off the town's photos and a video
(youtu.be/48H0WqtSBuY). Day skiing only, 10-16 h. Houses and streets are
OpenStreetMap's.
Run: python3 scripts/build-tohma-3d.py
"""
import json, math, urllib.parse, urllib.request
from ski3d import Hill, centre, finish, view

hill = Hill(142.5320, 142.5405, 43.8336, 43.8394,
            trace=(142.533875, 142.539368, 43.834527, 43.838489, 1024, 1024))  # the photo traced on
traced = lambda pts: [hill.traced(*p) for p in pts]
clearing = traced([(40, 540), (100, 515), (250, 495), (420, 455), (600, 405), (740, 390), (850, 470), (800, 515),
                   (795, 585), (700, 620), (470, 675), (250, 725), (110, 740), (105, 650), (55, 600)])
runs = [{"course": "當麻山ゲレンデ", "level": "blue", "width": 70, "label": 0.5,
         "points": traced([(90, 565), (210, 565), (350, 535), (500, 490), (640, 470), (755, 505)])}]
lifts = [{"name": "拖繩", "kind": "rope", "points": [hill.metres(p) for p in ([142.53745, 43.83622], [142.53448, 43.83573])]}]


def aside(line, off, start=0.05, end=0.95):
    """A stretch of a straight line, moved off to one side."""
    (ax, az), (bx, bz) = line
    long = math.hypot(bx - ax, bz - az)
    ox, oz = -(bz - az) / long * off, (bx - ax) / long * off
    return [[round(ax + (bx - ax) * t + ox, 1), round(az + (bz - az) * t + oz, 1)] for t in (start, end)]


nets = [aside(lifts[0]["points"], -7, 0.05, 0.9)]
lodge = {"points": traced([(798, 524), (834, 492), (861, 520), (824, 556)]), "height": 7, "wall": "#efe9dc", "roof": "#3f7f6f"}
parking = [traced([(815, 335), (960, 325), (1012, 385), (975, 440), (900, 490), (835, 432)])]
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


middle = hill.metres([142.5362, 43.8362])
town, roads = [], []
for way in osm(43.8260, 142.5220, 43.8460, 142.5500):
    points = [hill.metres([p["lon"], p["lat"]]) for p in way["geometry"]]
    if "building" in way["tags"]:
        if math.dist(centre(points), middle) < 850 and math.dist(centre(points), centre(lodge["points"])) > 30:
            town.append(block(points))
    elif way["tags"]["highway"] in ("primary", "secondary", "tertiary", "residential", "unclassified") \
            and math.dist(centre(points), middle) < 700:
        roads.append({"points": points, "width": 12 if way["tags"]["highway"] in ("primary", "secondary") else 7})

finish(hill, "tohma", runs, lifts, clearings=[clearing], buildings=[lodge], parking=parking,
       roads=roads, town=town, nets=nets, places=places,
       view={**view(hill, lifts, centre(lodge["points"]), 220), "near": 360, "polar": 52,
             # The slope faces east: lit from there, or it lies in shade.
             "sun": [0.8, 0.55, 0.35]})
print(len(town), "houses", len(roads), "streets")
