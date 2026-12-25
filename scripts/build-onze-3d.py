"""Snow Cruise Onze, after its own map (public/assets/onze-course-map-ja.png).
Runs and lifts: OpenStreetMap, matched to the map's names; ディア and ダイビング
are not there and are placed by eye (dashed). Centre house and parking traced
over GSI aerial photos. Run: python3 scripts/build-onze-3d.py
"""
from ski3d import Hill, centre, finish, lift, line, run, view

hill = Hill(141.1207, 141.1355, 43.1385, 43.1495, trace=(141.12216, 141.13418, 43.13972, 43.14825, 1121, 1090))
traced = lambda pts: [hill.traced(*p) for p in pts]

family = line([141.12765, 43.14286], [141.13202, 43.1458])
down = line([141.12452, 43.1413], [141.12765, 43.14286])
top = line([141.12452, 43.1413], [141.12566, 43.14328])
long = line([141.12566, 43.14328], [141.12958, 43.14581])
low = line([141.12958, 43.14581], [141.13195, 43.14621])
forest = line([141.1261, 43.14377], [141.12915, 43.14382])
twins = line([141.12566, 43.14328], [141.12765, 43.14286])
owl = [line([141.12701, 43.1454], [141.12981, 43.14642]), line([141.12981, 43.14642], [141.13147, 43.14675])]

# Where パノラマ ends and サンシャイン begins: the foot of フォレスト.
cut = min(range(len(long)), key=lambda i: abs(long[i][0] - 141.1261) + abs(long[i][1] - 43.14377))
steep = max(2, len(down) * 3 // 5)


def plain(course, level, width, points, label=None, **extra):
    return {"course": course, "level": level, "width": width, "points": points, **({"label": label} if label else {}), **extra}


# level = the colour on the official map: green, red, black.
runs = [
    run(hill, "ファミリーコース", "easy", 40, [family], 0.55),
    run(hill, "パノラマコース", "easy", 30, [top, long[: cut + 1]], 0.5),
    run(hill, "サンシャインコース", "hard", 40, [long[cut:], low], 0.5),
    run(hill, "フォレストコース", "easy", 24, [forest], 0.5),
    run(hill, "ツインズコース", "hard", 26, [twins], 0.45),
    run(hill, "ダウンヒルコース", "expert", 30, [down[: steep + 1]], 0.55),
    run(hill, "ダウンヒルコース", "hard", 30, [down[steep:]]),
    run(hill, "オウルコース", "hard", 26, owl, 0.5),
    plain("ディアコース", "easy", 18, traced([(232, 866), (262, 800), (296, 728)]), 0.4, dashed=True),
    plain("ダイビングコース", "expert", 22, traced([(268, 812), (330, 762), (398, 714)]), 0.6, dashed=True),
]
lifts = [
    lift(hill, "全景 4 人吊椅", "four", [141.13202, 43.1458], [141.12452, 43.1413]),
    lift(hill, "Sunshine 雙人吊椅", "pair", [141.13147, 43.14675], [141.12701, 43.1454]),
]

house = {"points": traced([(1008, 238), (1056, 262), (1036, 312), (990, 288)]), "height": 10, "wall": "#eef0ec", "roof": "#6d7f8d"}
huts = [{"at": hill.traced(*p), "width": 10, "depth": 8, "roof": "#b5372b"} for p in [(934, 298), (868, 208), (236, 856)]]
parking = [traced([(985, 345), (1068, 352), (1072, 425), (968, 408), (958, 385)])]
areas = [{"points": traced([(925, 250), (962, 268), (940, 300), (905, 285)]), "color": "#ffe39a"}]
places = [{"at": at, "name": name, "up": up, "priority": priority} for at, name, up, priority in [
    (centre(house["points"]), "中心屋・租借・雪票・餐廳", 20, 3),
    (hill.traced(933, 275), "初學者專區", 4, 4),
    (centre(parking[0]), "停車場", 8, 4),
]]
clearings = [traced([(850, 180), (960, 240), (955, 330), (880, 340), (690, 330), (690, 250)])]
finish(hill, "onze", runs, lifts, clearings, buildings=[house], huts=huts, parking=parking, areas=areas, places=places,
       view=view(hill, lifts, centre(house["points"]), 420))
