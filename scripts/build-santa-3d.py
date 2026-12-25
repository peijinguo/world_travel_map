"""Santa Present Park, after its own map (public/assets/santa-present-park-course-map.jpg).
Runs and lifts: OpenStreetMap, matched to the map's six courses. Buildings,
parking and the snow escalator traced over GSI aerial photos.
Run: python3 scripts/build-santa-3d.py
"""
from ski3d import Hill, centre, finish, lift, line, run, view

hill = Hill(142.2920, 142.3065, 43.7522, 43.7640, trace=(142.29343, 142.30471, 43.75345, 43.76274, 1052, 1199))
traced = lambda pts: [hill.traced(*p) for p in pts]
C = lambda colour: {"color": colour}  # each course has its own colour on the map
blacky_w = line([142.29561, 43.75539], [142.30243, 43.75995])
runs = [
    run(hill, "登山道コース", "easy", 14, [line([142.29581, 43.75505], [142.30271, 43.75997])], 0.55, **C("#9b5fa5")),
    run(hill, "スノパラコース", "easy", 28, [line([142.29683, 43.75495], [142.30245, 43.75948])], 0.45, **C("#f29100")),
    run(hill, "ブラッキーコース", "easy", 32, [line([142.29566, 43.75533], [142.30249, 43.75989])], 0.6, **C("#e60012")),
    run(hill, "ブラッキーコース", "easy", 32, [blacky_w], **C("#e60012")),
    run(hill, "センターコース", "easy", 30, [line([142.29937, 43.75879], [142.30182, 43.761])], 0.5, **C("#00a0e9")),
    run(hill, "グリーンコース", "easy", 32, [line([142.29543, 43.75688], [142.30079, 43.76118])], 0.55, **C("#16a34a")),
    run(hill, "グリーンコース", "easy", 28, [line([142.2955, 43.75684], [142.29818, 43.75857])], **C("#16a34a")),
    run(hill, "スラロームバーン", "easy", 30, [line([142.29543, 43.75688], [142.30071, 43.76124])], 0.4, **C("#f08cb4")),
]
# The two centre runs share both ends: take the other one too.
import json
runs += [{**runs[4], "label": None, "points": hill.path([f["geometry"]["coordinates"]])}
         for f in json.load(open("public/ski-map/japan-ski.geojson", encoding="utf-8"))["features"]
         if f["properties"]["kind"] == "run" and f["geometry"]["type"] == "LineString"
         and abs(f["geometry"]["coordinates"][0][0] - 142.29937) < 0.00005 and hill.path([f["geometry"]["coordinates"]]) != runs[4]["points"]]
lifts = [
    {"name": "Blacky 吊椅", "kind": "pair", "points": hill.path([line([142.30249, 43.75989], [142.29566, 43.75533])])},
    {"name": "Center 吊椅", "kind": "pair", "points": hill.path([line([142.30182, 43.761], [142.29937, 43.75879])])},
    {"name": "Green 吊椅", "kind": "pair", "points": hill.path([line([142.30079, 43.76118], [142.2955, 43.75684])])},
]
B = lambda pts, h, wall, roof: {"points": traced(pts), "height": h, "wall": wall, "roof": roof}
buildings = [
    B([(803, 180), (850, 215), (838, 230), (792, 196)], 8, "#d9894a", "#2f7d52"),   # Valentine chapel / tickets
    B([(852, 217), (878, 238), (858, 265), (835, 244)], 11, "#b5683a", "#2c3440"),  # Christmas lodge
    B([(876, 272), (900, 264), (945, 338), (921, 350)], 9, "#eef0ec", "#c9d2de"),
    B([(699, 100), (715, 104), (708, 126), (694, 121)], 5, "#e9ecef", "#2f7d52"),   # kids' tunnels
    B([(688, 134), (703, 138), (696, 158), (683, 154)], 5, "#e9ecef", "#2f7d52"),
]
parking = [traced([(512, 88), (690, 100), (678, 178), (512, 165)]), traced([(818, 135), (892, 137), (890, 195), (815, 190)]),
           traced([(818, 100), (890, 100), (890, 132), (820, 132)])]
carpets = [[hill.traced(768, 262), hill.traced(722, 322)]]
areas = [{"points": traced([(745, 130), (805, 150), (795, 185), (740, 165)]), "color": "#ffe39a"}]
places = [{"at": at, "name": name, "up": up, "priority": priority} for at, name, up, priority in [
    (centre(buildings[1]["points"]), "聖誕小屋（雪校・租借・餐廳）", 20, 3),
    (centre(buildings[0]["points"]), "雪票・服務台", 14, 3),
    (hill.traced(745, 292), "魔毯", 5, 3),
    (hill.traced(775, 160), "兒童雪場", 5, 4),
    (centre(parking[0]), "停車場", 8, 4),
    (hill.traced(195, 978), "ニコラス展望塔", 56, 2),
]]
finish(hill, "santa", runs, lifts, buildings=buildings, parking=parking, carpets=carpets, areas=areas, places=places,
       towers=[hill.traced(195, 978)], clearings=[traced([(640, 150), (800, 190), (860, 330), (760, 380), (640, 230)])],
       view=view(hill, lifts, centre(buildings[1]["points"]), 420))
