"""Builds the data behind the Hakodate Nanae 3D trail map (SkiScene3D.jsx),
following the resort's own 2026-27 trail map (public/assets/hakodate-nanae-course-map.jpg).
Lifts are OpenStreetMap's and runs are read off that map (nanae-trace.py); buildings
are OpenStreetMap footprints; parking and play areas were traced over GSI aerial
photos. Run by hand: python3 scripts/build-nanae-3d.py
"""
import json

from ski3d import Hill

WEST, EAST, SOUTH, NORTH = 140.7425, 140.7705, 41.9555, 41.9895
# The window the base was traced in (GSI photo, zoom 18).
hill = Hill(WEST, EAST, SOUTH, NORTH, trace=(140.7430, 140.7500, 41.9845, 41.9895, 1305, 1254))
metres, traced, path = hill.metres, hill.traced, hill.path
segment = hill.finder((140.757, 41.973), (0.02, 0.02))
# Each run as the official map draws it (scripts/nanae-trace.py).
with open("scripts/nanae-runs.json", encoding="utf-8") as f:
    T = json.load(f)


def run(course, level, width, name, label=None):
    return {"course": course, "level": level, "width": width, "points": path([T[name]]), **({"label": label, "code": CODES[course]} if label else {})}


# The letter the official map gives each course.
CODES = dict(zip(["小沼コース", "ファミリーコース", "大沼コース", "からまつコース", "しらかばコース", "チャンピオンコース", "チャレンジコース", "とどまつコース"], "ABCDEFGH"))


# level, as the map colours them: easy (green), mid (purple), hard (red).
runs = [
    run("小沼コース", "easy", 50, "a", 0.45),
    run("ファミリーコース", "easy", 50, "b", 0.4),
    run("大沼コース", "easy", 46, "c", 0.45),
    run("大沼コース", "easy", 50, "c_top"),
    run("からまつコース", "easy", 30, "d", 0.4),
    run("からまつコース", "easy", 28, "d_join"),
    run("からまつコース", "easy", 28, "d_top"),
    run("しらかばコース", "easy", 40, "e_ridge", 0.75),
    run("しらかばコース", "easy", 70, "e_down"),
    run("チャンピオンコース", "mid", 40, "f_top", 0.45),
    run("チャンピオンコース", "mid", 44, "f_link"),
    run("チャンピオンコース", "mid", 36, "f_down"),
    run("チャレンジコース", "mid", 50, "g", 0.45),
    run("チャレンジコース", "mid", 34, "g_top"),
    run("とどまつコース", "hard", 30, "h", 0.3),
    run("", "easy", 28, "quad_link"),
    run("", "easy", 28, "west"),
]


def lift(name, kind, start, end):
    return {"name": name, "kind": kind, "points": path([segment(start, end)])}


lifts = [
    lift("6 人廂型纜車", "gondola", [140.74686, 41.98637], [140.76625, 41.96163]),
    lift("第 1 雙人吊椅", "pair", [140.74738, 41.98671], [140.75404, 41.9795]),
    lift("第 1 高速吊椅", "quad", [140.75667, 41.97181], [140.76509, 41.95814]),
]

# OpenStreetMap footprints, height in m, walls, roof. Centre house (gondola),
# foot cafe, restaurant, rest house, kids' room, gondola top station, Peak Cafe.
BUILDINGS = [
    ([[140.746681, 41.98665], [140.746902, 41.986385], [140.746857, 41.986366], [140.746779, 41.986334], [140.746563, 41.986598]], 13, "#e9ecef", "#2c3440"),
    ([[140.747198, 41.98677], [140.747113, 41.986723], [140.747362, 41.986474], [140.747447, 41.986521]], 8, "#f0e2cc", "#9a4a3c"),
    ([[140.747634, 41.987226], [140.748003, 41.987408], [140.748095, 41.987305], [140.747726, 41.987123]], 9, "#dfe4ea", "#4f8a80"),
    ([[140.748408, 41.987466], [140.748206, 41.987352], [140.748288, 41.987283], [140.748493, 41.987389]], 7, "#f0e2cc", "#9a4a3c"),
    ([[140.748765, 41.987641], [140.748471, 41.98749], [140.74855, 41.987417], [140.748836, 41.987562]], 7, "#f0e2cc", "#6d7f8d"),
    ([[140.766324, 41.961662], [140.766253, 41.961629], [140.766, 41.961507], [140.766247, 41.961227], [140.766485, 41.961335], [140.766516, 41.961306], [140.76658, 41.961337]], 10, "#dfe4ea", "#2c3440"),
    ([[140.766937, 41.962123], [140.766972, 41.962013], [140.767129, 41.962042], [140.767105, 41.96215]], 8, "#3a4250", "#20262f"),
]
STREETS = [[[140.744863,41.991014],[140.745064,41.990877],[140.74519,41.990776],[140.74523,41.990667],[140.745122,41.990152],[140.744969,41.989584],[140.744906,41.989255],[140.744919,41.989101],[140.745184,41.988077],[140.745281,41.98788],[140.74538,41.987778],[140.745569,41.987666],[140.74642,41.987246],[140.746855,41.986984]],[[140.750589,41.990981],[140.750058,41.991168]],[[140.749187,41.991311],[140.74642,41.9911],[140.745995,41.991063],[140.745644,41.991033],[140.745176,41.990988],[140.745021,41.991005],[140.744863,41.991014],[140.744685,41.991057],[140.744071,41.991271],[140.743473,41.991489],[140.743022,41.991677],[140.741808,41.992176],[140.741242,41.992386],[140.740552,41.992668],[140.739608,41.993142],[140.738808,41.993546],[140.738396,41.99372],[140.738126,41.993819],[140.737884,41.993887],[140.737237,41.994078],[140.736692,41.994224],[140.735562,41.994547],[140.73388,41.994956],[140.733607,41.995041]],[[140.750058,41.991168],[140.749751,41.991258],[140.74948,41.991308],[140.749187,41.991311]],[[140.753414,41.989968],[140.753128,41.990091],[140.75294,41.990136],[140.75254,41.990204],[140.752299,41.990266],[140.752096,41.990345],[140.751206,41.990761],[140.750589,41.990981]]]
PARKING = [[(545, 480), (690, 400), (820, 320), (1000, 220), (1150, 140), (1300, 150), (1300, 290), (1150, 390),
            (1010, 440), (900, 470), (845, 545), (790, 620), (735, 645), (690, 595), (640, 550)]]
# キッズパーク, twice on the official map: by the restaurant and by the centre house.
KIDS = [[(835, 625), (915, 590), (945, 660), (865, 695)], [(715, 690), (750, 675), (770, 710), (735, 730)]]

buildings = [{"points": [metres(p) for p in outline], "height": height, "wall": wall, "roof": roof}
             for outline, height, wall, roof in BUILDINGS]
roads = [{"points": [metres(p) for p in line], "width": 6} for line in STREETS]
# Only the stretches inside the modelled hill.
roads = [r for r in roads if all(0 < x < hill.width and 0 < z < hill.depth for x, z in r["points"])]
parking = [[traced(*p) for p in polygon] for polygon in PARKING]
areas = [{"points": [traced(*p) for p in outline], "color": "#ffe39a"} for outline in KIDS]

# Operators' cabins at the chairlift ends.
huts = [{"at": [round(x + 11, 1), round(z + 4, 1)], "width": 11, "depth": 9, "roof": "#b5372b"}
        for x, z in (lifts[1]["points"][-1], lifts[2]["points"][0], lifts[2]["points"][-1])]


def beside(points, every, off):
    """Spots every so many metres along a line, off to one side of it."""
    spots, carried = [], every / 2
    for (ax, az), (bx, bz) in zip(points, points[1:]):
        long = ((bx - ax) ** 2 + (bz - az) ** 2) ** 0.5
        while long and carried < long:
            t = carried / long
            spots.append([round(ax + (bx - ax) * t - (bz - az) / long * off, 1),
                          round(az + (bz - az) * t + (bx - ax) / long * off, 1)])
            carried += every
        carried -= long
    return spots


# Night skiing floodlights: the two lit runs, 小沼 and 大沼, as the map marks them.
lamps = beside(path([T["a"]]), 70, -24) + beside(path([T["c"]]), 70, 22)

# The Peak Bell beside the Peak Cafe.
bells = [metres([140.76672, 41.96228])]

centre = lambda i: [round(sum(p[0] for p in buildings[i]["points"]) / len(buildings[i]["points"]), 1),
                    round(sum(p[1] for p in buildings[i]["points"]) / len(buildings[i]["points"]), 1)]
places = [{"at": at, "name": name, "up": up, "priority": priority} for at, name, up, priority in [
    (centre(0), "中心屋・纜車站・租借", 22, 3),
    (centre(1), "山麓咖啡", 14, 4),
    (centre(2), "餐廳 駒", 16, 3),
    (centre(3), "免費休息室", 14, 3),
    (centre(4), "兒童室", 12, 4),
    (traced(890, 645), "兒童樂園", 4, 4),
    (traced(930, 330), "免費停車場", 8, 4),
    (centre(6), "PEAK CAFE", 16, 3),
    (bells[0], "幸福之鐘", 10, 3),
]]

strokes = [(r["points"], max(r["width"] * 1.4, 36)) for r in runs]
strokes += [(l["points"], 22) for l in lifts]
# Open snow at the foot and around the summit buildings.
clearings = [[traced(*p) for p in [(640, 640), (800, 590), (960, 560), (990, 720), (1050, 880), (900, 900), (760, 820), (660, 720)]]]
for i in (5, 6):
    x, z = centre(i)
    clearings.append([[x - 30, z - 24], [x + 30, z - 24], [x + 30, z + 24], [x - 30, z + 24]])
hill.mask("nanae", clearings, strokes, [(r["points"], r["width"]) for r in roads], parking)

# How the scene first looks at it: from the base side, up the hill.
view = {"heading": -144, "polar": 58, "foot": centre(2), "footDistance": 420, "spacing": 19, "mesh": 17}
hill.save("nanae", 12, around=(WEST - 0.022, EAST + 0.022, SOUTH - 0.02, NORTH + 0.02, 65, 14),
          far=(140.62, 140.90, 41.86, 42.10, 230, 11), view=view, runs=runs, lifts=lifts, buildings=buildings,
          carpets=[], roads=roads, parking=parking, huts=huts, areas=areas, places=places, lamps=lamps, bells=bells)
