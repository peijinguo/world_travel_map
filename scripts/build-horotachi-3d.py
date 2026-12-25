"""ほろたちスキー場, after its own map (public/assets/horotachi-course-map.jpg).
Runs and lift: OpenStreetMap, matched to the map's names. Run: python3 scripts/build-horotachi-3d.py
"""
from ski3d import Hill, centre, finish, lift, line, run, view

hill = Hill(142.1283, 142.1432, 44.0103, 44.0203, trace=(142.12967, 142.14172, 44.01146, 44.01924, 1123, 1008))
traced = lambda pts: [hill.traced(*p) for p in pts]
# level = the colour on the official map: green, red, dark red (advanced).
runs = [
    run(hill, "しらかばコース", "hard", 30, [line([142.13168, 44.01666], [142.13735, 44.01317])], 0.5),
    run(hill, "林間コース", "easy", 22, [line([142.13168, 44.01666], [142.13735, 44.01317])], 0.4),
]
# Two OSM ways share these ends: the south-western one is しらかば, the long northern one 林間.
import json
ways = [f["geometry"]["coordinates"] for f in json.load(open("public/ski-map/japan-ski.geojson", encoding="utf-8"))["features"]
        if f["geometry"]["type"] == "LineString" and abs(f["geometry"]["coordinates"][0][0] - 142.13168) < 0.0001
        and abs(f["geometry"]["coordinates"][-1][0] - 142.13735) < 0.0001 and f["properties"]["kind"] == "run"]
south, north = sorted(ways, key=lambda c: max(p[1] for p in c))
runs[0]["points"], runs[1]["points"] = hill.path([south]), hill.path([north])
runs += [
    run(hill, "ほろたちコース", "maroon", 28, [line([142.13448, 44.016], [142.13765, 44.01335])], 0.6),
    run(hill, "からまつコース", "hard", 30, [line([142.13168, 44.01666], [142.13835, 44.01398])], 0.55),
]
lifts = [lift(hill, "雙人吊椅", "pair", [142.13735, 44.01317], [142.13168, 44.01666])]
lodge = {"points": traced([(722, 828), (778, 787), (789, 803), (732, 844)]), "height": 8, "wall": "#dfe4ea", "roof": "#2f7fc4"}
huts = [{"at": hill.traced(*p), "width": 9, "depth": 8, "roof": "#b5372b"} for p in [(735, 765), (176, 322)]]
parking = [traced([(618, 912), (690, 830), (720, 848), (750, 830), (650, 930)])]
places = [{"at": at, "name": name, "up": up, "priority": priority} for at, name, up, priority in [
    (centre(lodge["points"]), "中心屋・休息", 18, 3), (centre(parking[0]), "停車場", 8, 4)]]
finish(hill, "horotachi", runs, lifts, buildings=[lodge], huts=huts, parking=parking, places=places,
       view=view(hill, lifts, centre(lodge["points"]), 400))
