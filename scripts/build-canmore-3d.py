"""Canmore Ski Village, after its own map (public/assets/canmore-course-map.jpg).
Runs, lifts, buildings and parking: OpenStreetMap. Run: python3 scripts/build-canmore-3d.py
"""
from ski3d import Hill, beside, centre, finish, lift, line, run, view

hill = Hill(142.5300, 142.5515, 43.7245, 43.7365, trace=(142.53178, 142.55045, 43.72704, 43.73542, 1740, 1081))
m = hill.metres

rocky = line([142.5482, 43.72979], [142.53683, 43.73035])
maple = line([142.5482, 43.72979], [142.5364, 43.72898])
rabbit_a = line([142.542, 43.7306], [142.53576, 43.72978])
# level = the colour of the line on the official map: green, red, purple, black.
runs = [
    run(hill, "ラビットコース", "easy", 34, [rabbit_a], 0.45),
    run(hill, "ラビットコース", "easy", 34, [line([142.54205, 43.73127], [142.53666, 43.73027])]),
    run(hill, "メイプルコース", "easy", 34, [maple], 0.45),
    run(hill, "ロッキーコース", "hard", 26, [rocky], 0.5),
    run(hill, "カリブーコース", "hard", 28, [line([142.54685, 43.73065], [142.54489, 43.72948])], 0.4),
    run(hill, "マーモットコース", "hard", 28, [line([142.54826, 43.72953], [142.54343, 43.72899])], 0.6),
    run(hill, "バッファローコース", "hard", 26, [line([142.54255, 43.73244], [142.53974, 43.73143])], 0.6),
    run(hill, "キャニオンコース", "mid", 28, [line([142.54678, 43.73069], [142.54241, 43.73064])], 0.55),
    run(hill, "デスバレーコース", "expert", 20, [line([142.5453, 43.73215], [142.54255, 43.73244])], 0.5, dashed=True),
]
lifts = [
    lift(hill, "4 人吊椅", "four", [142.5348, 43.72916], [142.5482, 43.72979]),
    lift(hill, "2 人吊椅", "pair", [142.53378, 43.72983], [142.54207, 43.73092]),
]

B = lambda pts, h, wall, roof: {"points": [m(p) for p in pts], "height": h, "wall": wall, "roof": roof}


def box(lon, lat, w, d):
    """A plain footprint of w by d metres about a spot."""
    x, z = m([lon, lat])
    return [[x - w / 2, z - d / 2], [x + w / 2, z - d / 2], [x + w / 2, z + d / 2], [x - w / 2, z + d / 2]]


def house(lon, lat, w, d, h, wall, roof):
    return {"points": box(lon, lat, w, d), "height": h, "wall": wall, "roof": roof}


# Sizes read off the aerial photo; spots are OpenStreetMap's.
buildings = [
    house(142.53484, 43.7287, 30, 22, 8, "#f0e2cc", "#9a4a3c"),   # センターハウス
    house(142.53511, 43.72825, 18, 12, 7, "#f0e2cc", "#6d7f8d"),  # スキー学校
    house(142.53536, 43.72804, 34, 26, 9, "#dfe4ea", "#4f8a80"),  # 物産センター
    house(142.53986, 43.72706, 48, 30, 10, "#eef0ec", "#3f6f8a"),  # きとろん
    house(142.53462, 43.72919, 26, 16, 7, "#e9ecef", "#2c3440"),  # quad's lower station
]
cabins = [(142.53601, 43.72874), (142.53548, 43.72829), (142.53538, 43.72864), (142.53567, 43.7289), (142.5358, 43.72894),
          (142.53623, 43.72851), (142.53646, 43.72828), (142.5366, 43.72813), (142.53703, 43.72819), (142.53727, 43.7278),
          (142.53651, 43.72709), (142.5371, 43.72726), (142.53624, 43.7279), (142.53638, 43.72767), (142.53655, 43.72746),
          (142.53669, 43.72724)]
huts = [{"at": m(p), "width": 9, "depth": 8, "roof": "#b5372b"} for p in cabins]
huts += [{"at": [x + 10, z + 4], "width": 11, "depth": 9, "roof": "#f7fafd"} for x, z in (lifts[0]["points"][-1], lifts[1]["points"][-1])]

traced = lambda pts: [hill.traced(*p) for p in pts]
# The two car parks by the lift feet are drawn west of where OpenStreetMap has
# them, which ran over the stations and the ground people queue on.
parking = [traced([(13, 752), (68, 678), (141, 728), (85, 803)]), traced([(152, 815), (184, 780), (234, 815), (207, 858)]),
           traced([(172, 1010), (200, 978), (262, 1030), (292, 995), (310, 1012), (262, 1070)])]
# ちびっこ広場, south of the pair lift's foot as the map draws it.
areas = [{"points": traced([(262, 690), (330, 678), (345, 735), (275, 748)]), "color": "#ffe39a"}]
places = [{"at": at, "name": name, "up": up, "priority": priority} for at, name, up, priority in [
    (centre(buildings[0]["points"]), "中心屋・租借・雪票", 18, 3),
    (centre(buildings[1]["points"]), "雪校", 12, 4),
    (centre(buildings[2]["points"]), "物產中心", 16, 3),
    (centre(buildings[3]["points"]), "きとろん溫泉", 18, 3),
    (m([142.53655, 43.72760]), "小木屋", 12, 4),
    (hill.traced(303, 712), "兒童廣場", 5, 4),
    (hill.traced(78, 742), "停車場", 8, 4),
]]
# Night lights where the map marks them: along メイプル, ラビット A and the quad's foot.
lamps = (beside(hill.path([maple]), 75, -24) + beside(hill.path([rabbit_a]), 80, 22)
         + beside(lifts[0]["points"], 60, 14)[:6])
clearings = [traced([(150, 700), (480, 600), (520, 860), (300, 900), (200, 830)])]
finish(hill, "canmore", runs, lifts, clearings, buildings=buildings, huts=huts, parking=parking, areas=areas,
       places=places, lamps=lamps, view=view(hill, lifts, centre(buildings[0]["points"]), 450))
