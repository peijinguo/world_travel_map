"""かもい岳 東ゲレンデ, after its own map (public/assets/kamoidake-east-course-map.jpg).
Lifts: OpenStreetMap. OpenStreetMap has no runs on this side, so they are traced
over the GSI aerial photo, in the order the official map draws them.
Run: python3 scripts/build-kamoidake-3d.py
"""
from ski3d import Hill, centre, finish, lift, view

hill = Hill(142.0030, 142.0225, 43.5155, 43.5250, trace=(141.99286, 142.02105, 43.51647, 43.524, 2628, 968))
# Points as picked off the photo shown 2000 px wide.
traced = lambda pts: [hill.traced(x * 1.314, y * 1.314) for x, y in pts]


def run(course, level, width, pts, label=None):
    return {"course": course, "level": level, "width": width, "points": traced(pts), **({"label": label} if label else {})}


runs = [
    run("バンビコース", "easy", 34, [(1475, 300), (1600, 278), (1700, 280), (1800, 320)], 0.4),
    run("第1ゲレンデ", "hard", 34, [(1030, 420), (1100, 355), (1250, 315), (1420, 300), (1520, 320)], 0.45),
    run("第1ゲレンデ", "easy", 34, [(1520, 320), (1650, 330), (1810, 360)]),
    run("大会コース", "hard", 34, [(1035, 445), (1110, 420), (1300, 365), (1550, 350), (1810, 378)], 0.5),
    run("トレーニングバーン", "hard", 28, [(1030, 478), (1200, 452), (1450, 415), (1700, 390)], 0.35),
    run("第２ゲレンデ", "hard", 32, [(1020, 508), (1045, 585), (1150, 600), (1300, 585), (1420, 535)], 0.55),
    run("第２ゲレンデ", "easy", 32, [(1420, 535), (1600, 500), (1780, 455), (1830, 415)]),
]
lifts = [
    lift(hill, "第 1 吊椅", "pair", [142.01877, 43.51993], [142.00697, 43.51891]),
    lift(hill, "第 2 吊椅", "pair", [142.01905, 43.52205], [142.01201, 43.52165]),
]
lodge = {"points": traced([(1856, 305), (1874, 305), (1874, 358), (1856, 358)]), "height": 9, "wall": "#8a6a52", "roof": "#b5372b"}
huts = [{"at": hill.traced(x * 1.314, y * 1.314), "width": 10, "depth": 8, "roof": "#c4702c"} for x, y in [(1852, 405), (1868, 198), (1356, 224), (990, 500)]]
parking = [traced([(1782, 140), (1850, 138), (1885, 170), (1882, 185), (1782, 182)])]
places = [{"at": at, "name": name, "up": up, "priority": priority} for at, name, up, priority in [
    (centre(lodge["points"]), "中心屋", 18, 3), (centre(parking[0]), "停車場", 8, 4)]]
finish(hill, "kamoidake", runs, lifts, buildings=[lodge], huts=huts, parking=parking, places=places,
       view=view(hill, lifts, centre(lodge["points"]), 450))
