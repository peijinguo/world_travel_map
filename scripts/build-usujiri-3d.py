"""函館市臼尻スキー場. There is no official trail map and nothing in OpenStreetMap, so
the slope is traced off the GSI aerial photo (the clearing above the lodge),
checked against the photos on the city's and the operator's pages. The two rope
tows have the official lengths (170 m, 206 m); which side of the slope they run
on, and where the six light poles stand, is read from those photos and is the
least certain part. Run: python3 scripts/build-usujiri-3d.py
"""
from ski3d import Hill, centre, finish, view

hill = Hill(140.9338, 140.9422, 41.9258, 41.9314,
            trace=(140.933990, 140.940857, 41.925781, 41.930890, 1280, 1280))  # the photo traced on
traced = lambda pts: [hill.traced(*p) for p in pts]
clearing = traced([(1000, 350), (1040, 380), (1080, 450), (1070, 505), (1000, 590), (900, 700), (830, 765), (780, 775),
                   (700, 745), (600, 765), (480, 785), (370, 810), (325, 815), (345, 760), (380, 700), (440, 668),
                   (520, 655), (640, 645), (720, 625), (790, 590), (850, 540), (880, 480), (895, 420), (940, 370)])
# The operator names them ゲレンデ1 and 2 and grades neither.
runs = [
    {"course": "第 1 ゲレンデ", "level": "blue", "width": 44, "label": 0.5, "points": traced([(795, 665), (875, 600), (940, 525), (995, 455)])},
    {"course": "第 2 ゲレンデ", "level": "blue", "width": 28, "label": 0.5, "points": traced([(372, 772), (470, 725), (590, 705), (700, 690), (795, 665)])},
]
lifts = [
    {"name": "第 1 拖繩", "kind": "rope", "points": traced([(1055, 485), (795, 738)])},
    {"name": "第 2 拖繩", "kind": "rope", "boards": False,  # 官網：單板只能用第 1 條
     "points": traced([(795, 720), (600, 750), (365, 797)])},
]
lodge = {"points": traced([(1020, 390), (1045, 376), (1063, 408), (1038, 423)]), "height": 7, "wall": "#8a5a36", "roof": "#3f6fa8"}
parking = [traced([(925, 245), (965, 255), (1010, 325), (990, 345), (945, 290)])]
roads = [{"points": traced([(972, 138), (920, 175), (903, 215), (925, 248), (975, 300), (1000, 345), (1020, 385)]), "width": 6}]
lamps = traced([(1070, 515), (880, 420), (905, 685), (770, 590), (590, 658), (420, 685)])
places = [{"at": centre(lodge["points"]), "name": "中心屋・休息小屋", "up": 16, "priority": 3},
          {"at": centre(parking[0]), "name": "停車場", "up": 8, "priority": 4}]
finish(hill, "usujiri", runs, lifts, clearings=[clearing], buildings=[lodge], parking=parking, roads=roads,
       lamps=lamps, places=places, # A hill this small is framed from much closer than the big ones.
       view={**view(hill, lifts, centre(lodge["points"]), 220), "near": 260, "polar": 50,
             # The runs face east: lit from there, or the whole hill lies in shade.
             "sun": [0.8, 0.55, 0.35]})
