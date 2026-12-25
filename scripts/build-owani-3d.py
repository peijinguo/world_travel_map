"""大鰐温泉スキー場, after its own map (public/assets/owani-course-map.jpg).
Runs and lifts: OpenStreetMap, matched to the map's names. The long winding
雨池パノラマ course is not in OpenStreetMap and is left out. Buildings and
parking traced over GSI aerial photos. Run: python3 scripts/build-owani-3d.py
"""
from ski3d import Hill, centre, finish, line, run, view

hill = Hill(140.5615, 140.5815, 40.4935, 40.5100, trace=(140.56266, 140.58006, 40.49445, 40.50905, 1622, 1789))
traced = lambda pts: [hill.traced(*p) for p in pts]
# level = the colour on the official map: green easy, pink intermediate, blue advanced.
runs = [
    run(hill, "ラビットコース", "easy", 24, [line([140.57006, 40.50439], [140.56466, 40.50702])], 0.45),
    run(hill, "雨池国際コース", "blue", 30, [line([140.57408, 40.49646], [140.57212, 40.49799])]),
    run(hill, "雨池国際コース", "pink", 30, [line([140.57212, 40.49799], [140.56794, 40.50413])], 0.35),
    run(hill, "チャンピオン", "pink", 26, [line([140.56848, 40.49925], [140.56812, 40.50332])], 0.5),
    run(hill, "馬の背", "pink", 26, [line([140.56794, 40.50413], [140.56488, 40.50718])], 0.4),
    run(hill, "パラダイスゲレンデ", "easy", 40, [line([140.57577, 40.49595], [140.57794, 40.50015])], 0.5),
    run(hill, "滝の沢ゲレンデ", "blue", 32, [line([140.57757, 40.50049], [140.57394, 40.50242])], 0.45),
    run(hill, "神沢バーン", "blue", 30, [line([140.57757, 40.50049], [140.57574, 40.50318]), line([140.57574, 40.50318], [140.57184, 40.5049])], 0.35),
    run(hill, "前平バーン", "blue", 30, [line([140.57712, 40.50147], [140.57435, 40.5024])], 0.55),
    run(hill, "大谷バーン", "easy", 30, [line([140.57456, 40.50255], [140.57046, 40.50537])], 0.5),
]
# The two runs below the middle station share both ends: the other is ファミリー.
import json
runs += [{**runs[-1], "course": "ファミリーゲレンデ", "points": hill.path([f["geometry"]["coordinates"]])}
         for f in json.load(open("public/ski-map/japan-ski.geojson", encoding="utf-8"))["features"]
         if f["properties"]["kind"] == "run" and f["geometry"]["type"] == "LineString"
         and abs(f["geometry"]["coordinates"][0][0] - 140.57456) < 0.00005 and hill.path([f["geometry"]["coordinates"]]) != runs[-1]["points"]]


def lift(name, start, end):
    return {"name": name, "kind": "pair", "points": hill.path([line(start, end)])}


lifts = [
    lift("雨池雙人吊椅", [140.56466, 40.50702], [140.57006, 40.50439]),
    lift("國際 Family 吊椅", [140.57046, 40.50537], [140.57757, 40.50049]),
    lift("第 3 雙人吊椅", [140.57577, 40.49595], [140.57794, 40.50015]),
]
# 大谷 is the north-eastern of the pair, ファミリー the one south-west of the lift.
if sum(p[1] for p in runs[-2]["points"]) / len(runs[-2]["points"]) > sum(p[1] for p in runs[-1]["points"]) / len(runs[-1]["points"]):
    runs[-2]["points"], runs[-1]["points"] = runs[-1]["points"], runs[-2]["points"]
B = lambda pts, h, wall, roof: {"points": traced(pts), "height": h, "wall": wall, "roof": roof}
buildings = [
    B([(158, 162), (192, 150), (205, 188), (170, 198)], 9, "#eef0ec", "#6d7f8d"),      # 雨池 ski centre
    B([(1296, 1622), (1365, 1640), (1350, 1695), (1280, 1665)], 18, "#eef0ec", "#8a5a4a"),  # hotel
    B([(1340, 1680), (1398, 1705), (1385, 1745), (1330, 1720)], 14, "#eef0ec", "#8a5a4a"),
]
huts = [{"at": hill.traced(*p), "width": 9, "depth": 8, "roof": "#b5372b"} for p in [(205, 245), (712, 452), (680, 575), (1405, 1018)]]
parking = [traced([(120, 90), (175, 88), (200, 150), (150, 160)]), traced([(1135, 1615), (1200, 1612), (1235, 1660), (1170, 1680)])]
places = [{"at": at, "name": name, "up": up, "priority": priority} for at, name, up, priority in [
    (centre(buildings[0]["points"]), "雨池滑雪中心（餐廳・租借・雪校）", 20, 3),
    (centre(buildings[1]["points"]), "青森ワイナリーホテル", 28, 3),
    (centre(parking[0]), "停車場", 8, 4),
]]
finish(hill, "owani", runs, lifts, buildings=buildings, huts=huts, parking=parking, places=places,
       view=view(hill, lifts[:2], centre(buildings[0]["points"]), 420))
