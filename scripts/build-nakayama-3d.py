"""上川町営中山スキー場. No official trail map, so the slope is traced off the GSI
aerial photo (the cleared strip above the base), with the rope tow from
OpenStreetMap and the netting, get-off point and car park read off a video
(youtu.be/ayR3EJRnSpo). One course and one rope tow, with night skiing, per
SURF&SNOW. The light poles and the hut are the least certain part. The town's
houses and streets are OpenStreetMap's.
Run: python3 scripts/build-nakayama-3d.py
"""
import json, math, urllib.parse, urllib.request
from ski3d import Hill, beside, centre, finish, view

hill = Hill(142.7745, 142.7850, 43.8488, 43.8555,
            trace=(142.776947, 142.782440, 43.850374, 43.854336, 1024, 1024))  # the photo traced on
traced = lambda pts: [hill.traced(*p) for p in pts]
clearing = traced([(420, 830), (470, 740), (520, 655), (560, 600), (620, 565), (700, 535), (760, 500), (820, 435),
                   (880, 385), (955, 335), (1015, 320), (1010, 385), (945, 420), (900, 475), (845, 530), (810, 545),
                   (835, 600), (800, 700), (760, 800), (720, 885), (500, 895), (430, 870)])
graves = traced([(735, 890), (800, 765), (1060, 840), (1040, 960)])
runs = [{"course": "中山ゲレンデ", "level": "blue", "width": 40, "label": 0.5,
         "points": traced([(965, 355), (890, 400), (805, 455), (725, 525), (690, 620), (630, 715), (550, 805)])}]
lifts = [{"name": "拖繩", "kind": "rope", "points": [hill.metres(p) for p in ([142.77964, 43.85114], [142.78058, 43.85217])]}]


def aside(line, off, start=0.05, end=0.95):
    """A stretch of a straight line, moved off to one side."""
    (ax, az), (bx, bz) = line
    long = math.hypot(bx - ax, bz - az)
    ox, oz = -(bz - az) / long * off, (bx - ax) / long * off
    return [[round(ax + (bx - ax) * t + ox, 1), round(az + (bz - az) * t + oz, 1)] for t in (start, end)]


nets = [aside(lifts[0]["points"], 6, 0.2, 0.86)]
lodge = {"points": traced([(486, 818), (516, 828), (509, 846), (480, 836)]), "height": 5, "wall": "#8a6a4d", "roof": "#3f6fa8"}
parking = [traced([(425, 838), (470, 848), (520, 885), (445, 888)])]
lamps = beside(runs[0]["points"], 80, -26)
places = [{"at": centre(lodge["points"]), "name": "小屋", "up": 14, "priority": 3},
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


middle = hill.metres([142.7800, 43.8515])
town, roads = [], []
for way in osm(43.8420, 142.7680, 43.8600, 142.7920):
    points = [hill.metres([p["lon"], p["lat"]]) for p in way["geometry"]]
    if "building" in way["tags"]:
        if math.dist(centre(points), middle) < 850 and math.dist(centre(points), centre(lodge["points"])) > 30:
            town.append(block(points))
    elif way["tags"]["highway"] in ("primary", "secondary", "tertiary", "residential", "unclassified") \
            and math.dist(centre(points), middle) < 700:
        roads.append({"points": points, "width": 12 if way["tags"]["highway"] in ("primary", "secondary") else 7})



def on_snow(x, z):
    """Inside the cleared slope, where a summer track lies buried all winter."""
    inside = False
    for (ax, az), (bx, bz) in zip(clearing, clearing[1:] + clearing[:1]):
        if (az > z) != (bz > z) and x < ax + (bx - ax) * (z - az) / (bz - az):
            inside = not inside
    return inside


roads = [r for r in roads if not any(on_snow(*p) for p in r["points"])]
finish(hill, "nakayama", runs, lifts, clearings=[clearing, graves], buildings=[lodge], parking=parking,
       roads=roads, town=town, nets=nets, lamps=lamps, places=places,
       view={**view(hill, lifts, centre(lodge["points"]), 220), "near": 320, "polar": 52})
print(len(town), "houses", len(roads), "streets")
