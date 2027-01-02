"""3D trail maps for resorts whose OpenStreetMap run names match their own map.

Each entry says how an OSM run maps to the official name and the colour it has
on that resort's map. Runs OSM leaves unnamed are drawn as narrow unlabelled
links. Buildings and parking: OpenStreetMap, cached in scripts/ski3d-osm/.
Run: python3 scripts/build-osm-3d.py [resort ...]
"""
import json, math, os, sys, time, urllib.parse, urllib.request
from ski3d import Hill, centre, finish, height, view

LOCATIONS = json.load(open("src/data/resortLocations.json", encoding="utf-8"))
FEATURES = json.load(open("public/ski-map/japan-ski.geojson", encoding="utf-8"))["features"]
OFFICIAL = json.load(open("scripts/ski3d-resorts.json", encoding="utf-8"))
HOSTS = ["https://maps.mail.ru/osm/tools/overpass/api/interpreter", "https://overpass.private.coffee/api/interpreter"]
LINK_LEVEL = {"novice": "easy", "easy": "easy", "intermediate": "hard", "advanced": "expert", "expert": "expert"}


def km(a, b):
    return math.hypot((a[0] - b[0]) * 111.32 * math.cos(math.radians(a[1])), (a[1] - b[1]) * 111.13)


def overpass(key, box):
    path = f"scripts/ski3d-osm/{key}.json"
    if os.path.exists(path):
        return json.load(open(path, encoding="utf-8"))
    w, e, s, n = box
    bb = f"{s},{w},{n},{e}"
    query = f'[out:json][timeout:60];(way["building"]({bb});way["highway"~"^(primary|secondary|tertiary|unclassified)$"]({bb});way["amenity"="parking"]({bb}););out geom tags;'
    for attempt in range(4):
        try:
            request = urllib.request.Request(HOSTS[attempt % 2], data=urllib.parse.urlencode({"data": query}).encode(),
                                             headers={"User-Agent": "map-build/1.0"})
            elements = json.load(urllib.request.urlopen(request, timeout=90))["elements"]
            os.makedirs("scripts/ski3d-osm", exist_ok=True)
            json.dump(elements, open(path, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
            return elements
        except Exception as error:
            print(key, "overpass:", error)
            time.sleep(15)
    return []


def build(key):
    resort = OFFICIAL[key]
    spot = LOCATIONS[resort["name"]]
    mine = []
    for feature in FEATURES:
        if feature["geometry"]["type"] != "LineString":
            continue
        c = feature["geometry"]["coordinates"]
        middle = c[len(c) // 2]
        if km(spot, middle) >= resort.get("reach", 3):
            continue
        name = feature["properties"].get("name")
        kind = "runs" if feature["properties"]["kind"] == "run" else "lifts"
        ends = f"@{c[0][0]:.5f},{c[0][1]:.5f}>{c[-1][0]:.5f},{c[-1][1]:.5f}"
        if resort.get("named_only") and name and ends not in resort["runs"]:
            # Neighbouring resorts share a mountain and some names: a name goes
            # to the nearest of the resorts whose own map has it.
            owners = [r["name"] for r in OFFICIAL.values() if r.get("named_only") and name in r[kind]]
        else:
            owners = list(LOCATIONS)
        # "also": a connected resort drawn on the same official map.
        if owners and min(owners, key=lambda n: km(LOCATIONS[n], middle)) in [resort["name"], *resort.get("also", [])]:
            mine.append(feature)
    points = [p for f in mine for p in f["geometry"]["coordinates"]]
    lons, lats = [p[0] for p in points], [p[1] for p in points]
    hill = Hill(min(lons) - 0.004, max(lons) + 0.004, min(lats) - 0.003, max(lats) + 0.003)

    def length(c):
        return sum(km(a, b) for a, b in zip(c, c[1:])) * 1000

    runs, longest = [], {}
    for f in mine:
        p, c = f["properties"], f["geometry"]["coordinates"]
        if p["kind"] != "run":
            continue
        # Where OSM stops a run short of where the official map takes it.
        c = c + resort.get("tails", {}).get(p["name"], [])
        start = f"@{c[0][0]:.5f},{c[0][1]:.5f}"
        # Unnamed OSM runs are matched to the official map one by one, by "@start>end".
        exact = f"{start}>{c[-1][0]:.5f},{c[-1][1]:.5f}"
        known = resort["runs"].get(exact) or (p["name"] and (resort["runs"].get(start) or resort["runs"].get(p["name"])))
        if known:
            # A third item is the number or letter the official map gives the run.
            course, level, *code = known
            run = {**({"code": code[0]} if code else {}), "course": course, "level": level, "width": resort.get("width", 30) if course else 18, "points": hill.path([c])}
            if course and length(c) > longest.get(course, (0, None))[0]:
                longest[course] = (length(c), run)
        else:
            run = {"course": "", "level": resort.get("links", {}).get(p["type"], LINK_LEVEL.get(p["type"], "easy")),
                   "width": 18, "points": hill.path([c])}
        runs.append(run)
    for _, run in longest.values():
        run["label"] = 0.5
    missing = {entry[0] for entry in resort["runs"].values()} - set(longest) - {""}
    if missing:
        print(key, "NOT FOUND:", missing)

    lifts, carpets = [], []
    for f in mine:
        p, c = f["properties"], f["geometry"]["coordinates"]
        if p["kind"] != "lift":
            continue
        low, high = c[0], c[-1]
        if height(*low) > height(*high):
            c = c[::-1]
        line = hill.path([c])
        if p["type"] == "magic_carpet":
            carpets.append([line[0], line[-1]])
            continue
        known = resort["lifts"].get(p["name"]) or resort["lifts"].get(f"@{f['geometry']['coordinates'][0][0]:.5f},{f['geometry']['coordinates'][0][1]:.5f}")
        kind = "gondola" if p["type"] in ("gondola", "cable_car") else "four" if "クワッド" in p["name"] else "pair"
        # A third item names the cabin livery in skiLift.js, where a resort has more than one.
        # Ski tows are ridden standing on the snow, not hung in the air.
        drag = p["type"] in ("rope_tow", "t-bar", "j-bar", "platter", "drag_lift")
        label, kind, *cabin = known if known else (p["name"] or ("拖繩" if drag else "吊椅"), "rope" if drag else kind)
        if drag:
            kind = "rope"
        lifts.append({"name": label, "kind": kind, "points": line, **({"cabin": cabin[0]} if cabin else {})})

    # A lift nowhere near any run is a neighbour's (盤溪 had one 2 km off): it would
    # pull the base, the centre house and the opening view away from the hill.
    spots = [q for r in runs for q in r["points"]]
    lifts = [l for l in lifts if any(math.dist(p, q) < 800 for p in l["points"] for q in spots)]

    buildings, parking, roads = [], [], []
    bottoms = [l["points"][0] for l in lifts]
    ends = bottoms + [l["points"][-1] for l in lifts]

    def near(at, spots, reach):
        return any(math.dist(at, s) < reach for s in spots)

    for element in overpass(key, (hill.west, hill.east, hill.south, hill.north)):
        tags = element.get("tags", {})
        outline = [hill.metres([g["lon"], g["lat"]]) for g in element["geometry"]]
        inside = all(0 < x < hill.width and 0 < z < hill.depth for x, z in outline)
        if not inside:
            continue
        at = centre(outline)
        if "building" in tags and len(outline) > 3 and near(at, ends, 260):
            xs, zs = [q[0] for q in outline], [q[1] for q in outline]
            size = (max(xs) - min(xs)) * (max(zs) - min(zs))
            if 60 < size < 20000:
                buildings.append({"points": outline[:-1], "height": 7 if size < 400 else 11, "wall": "#eef0ec",
                                  "roof": ["#9a4a3c", "#6d7f8d", "#4f8a80", "#2c3440"][len(buildings) % 4], "size": size,
                                  "name": tags.get("name", "")})
        elif tags.get("amenity") == "parking" and len(outline) > 3 and near(at, bottoms, 450):
            parking.append(outline[:-1])
        elif "highway" in tags:
            roads.append({"points": outline, "width": 7})
    buildings = sorted(buildings, key=lambda b: -b["size"])[:45]

    places = []
    for i, building in enumerate(buildings):
        label = resort.get("buildings", {}).get(building.pop("name"), None)
        building.pop("size")
        if label:
            places.append({"at": centre(building["points"]), "name": label, "up": 18, "priority": 3})
    # The biggest building at the lowest lift foot is the centre house.
    base = min(bottoms, key=lambda q: height(hill.west + q[0] / hill.m_lon, hill.north - q[1] / 111130))
    by_base = [b for b in buildings if math.dist(centre(b["points"]), base) < 260]
    foot = centre(by_base[0]["points"]) if by_base else base
    if by_base and not any(math.dist(p["at"], foot) < 40 for p in places):
        places.append({"at": foot, "name": "中心屋", "up": 18, "priority": 3})
    if parking:
        places.append({"at": centre(max(parking, key=len)), "name": "停車場", "up": 8, "priority": 4})

    finish(hill, key, runs, lifts, buildings=buildings, parking=parking, roads=roads, carpets=carpets, places=places,
           view={**view(hill, lifts, foot, 450), **resort.get("view", {})})
    print(key, "runs", len(runs), "lifts", len(lifts), "buildings", len(buildings))


for name in sys.argv[1:] or OFFICIAL:
    build(name)
