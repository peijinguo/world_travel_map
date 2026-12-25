"""暑寒別岳スキー場, after its own map (public/assets/mashike-shokanbetsu-course-map.gif).
Runs and lifts: OpenStreetMap, matched to the map's names; スノーボード is not
there and is placed by eye (dashed). Run: python3 scripts/build-shokanbetsu-3d.py
"""
from ski3d import Hill, beside, centre, finish, lift, line, run, view

hill = Hill(141.5262, 141.5438, 43.8022, 43.8122, trace=(141.52751, 141.54237, 43.80326, 43.81112, 1385, 1016))
m = hill.metres
traced = lambda pts: [hill.traced(*p) for p in pts]

seagull = line([141.53742, 43.80476], [141.52951, 43.80943])
upper = line([141.53725, 43.80522], [141.53292, 43.8086])
back = line([141.53292, 43.8086], [141.5298, 43.80945])
# Each run has its own colour on the official map, not a difficulty.
C = lambda colour: {"color": colour}
runs = [
    run(hill, "シーガルコース", "easy", 36, [seagull], 0.45, **C("#8a2d6b")),
    run(hill, "連絡コース", "easy", 24, [upper, back], 0.35, **C("#e23b3f")),
    run(hill, "ジャイアントコース", "easy", 30, [line([141.54037, 43.80903], [141.53346, 43.80875])], 0.5, **C("#1f9fe0")),
    run(hill, "ダイナミックコース", "easy", 28, [line([141.53979, 43.80773], [141.53561, 43.80739])], 0.5, **C("#3f9142")),
    run(hill, "チャレンジコース", "easy", 28, [line([141.54033, 43.80843], [141.53461, 43.80799])], 0.45, **C("#4b2f86")),
    {"course": "スノーボードコース", "level": "easy", "width": 22, "label": 0.5, "dashed": True, "color": "#a8772f",
     "points": traced([(720, 700), (800, 775), (860, 815), (905, 835)])},
]
lifts = [
    lift(hill, "第 1 雙人吊椅", "pair", [141.52951, 43.80943], [141.53742, 43.80476]),
    lift(hill, "第 2 雙人吊椅", "pair", [141.53346, 43.80875], [141.54037, 43.80903]),
]

lodge = {"points": traced([(115, 172), (138, 158), (153, 180), (130, 195)]), "height": 9, "wall": "#8a6a52", "roof": "#5a3a32"}
huts = [{"at": hill.traced(*p), "width": w, "depth": 8, "roof": "#b5372b"}
        for p, w in [((147, 213), 12), ((160, 232), 10), ((170, 245), 10), ((540, 300), 10), ((1212, 268), 10), ((935, 828), 10)]]
parking = [traced([(70, 215), (130, 205), (190, 262), (175, 330), (120, 350), (100, 290)])]
places = [{"at": at, "name": name, "up": up, "priority": priority} for at, name, up, priority in [
    (centre(lodge["points"]), "山莊（雪票・休息・食堂）", 18, 3),
    (centre(parking[0]), "停車場", 8, 4),
]]
lamps = beside(lifts[0]["points"], 80, -16)
clearings = [traced([(120, 160), (300, 180), (260, 260), (180, 250)]), traced([(480, 290), (580, 280), (600, 340), (500, 345)])]
finish(hill, "shokanbetsu", runs, lifts, clearings, buildings=[lodge], huts=huts, parking=parking, places=places,
       lamps=lamps, view=view(hill, lifts, centre(lodge["points"]), 420))
