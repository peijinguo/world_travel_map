"""Builds the data behind the Kurodake 3D trail map. The resort's map draws one
chairlift and four ways down beside it in an enlarged inset (public/assets/
kurodake-course-map.jpg); OpenStreetMap has only the lift. The runs are read off
that inset against the lift: how far up it, and how far out to its right. The
inset draws the area wider than it is, so the sideways distance is scaled down.
Run by hand: python3 scripts/build-kurodake-3d.py
"""
import math

from ski3d import Hill, finish, line, lift, run, view

BOTTOM, TOP = [142.93821, 43.70918], [142.92752, 43.70345]
STATION = [142.94023, 43.71106]  # the ropeway's upper station, 黒岳駅
hill = Hill(142.9215, 142.9445, 43.6995, 43.7135)

# Pixels in the inset (cropped and enlarged): the lift's two ends.
FOOT, HEAD = (122, 1553), (510, 163)
ux, uy = HEAD[0] - FOOT[0], HEAD[1] - FOOT[1]
long = math.hypot(ux, uy)
ux, uy = ux / long, uy / long
(ax, az), (bx, bz) = hill.metres(BOTTOM), hill.metres(TOP)
metres = math.hypot(bx - ax, bz - az)
vx, vz = (bx - ax) / metres, (bz - az) / metres


def at(x, y):
    up = ((x - FOOT[0]) * ux + (y - FOOT[1]) * uy) * metres / long
    out = ((x - FOOT[0]) * -uy + (y - FOOT[1]) * ux) * metres / long * 0.6
    east, south = ax + vx * up - vz * out, az + vz * up + vx * out
    return [hill.west + east / hill.m_lon, hill.north - south / 111130]


def course(name, level, pixels, label=None, width=30):
    return run(hill, name, level, width, [[at(*p) for p in pixels]], label)


UPPER = [(565, 182), (592, 205), (605, 240), (604, 290), (585, 345), (550, 385), (515, 430), (492, 480), (473, 525)]
runs = [
    course("スラローム", "hard", UPPER, 0.4, 44),
    course("スラローム", "hard", [(473, 525), (472, 580), (482, 640), (498, 695), (512, 750), (505, 820), (490, 865), (488, 905)]),
    course("スラローム", "hard", [(473, 525), (445, 555), (420, 585), (405, 630)]),
    course("リフト下", "easy", [(405, 630), (370, 760), (330, 900), (300, 1010), (262, 1150), (215, 1310), (158, 1520), (125, 1553)], 0.4),
    course("林間", "easy", [(488, 905), (440, 950), (395, 1010), (368, 1070), (365, 1160), (352, 1240), (320, 1300), (245, 1335), (215, 1335)], 0.4),
    course("雪庇", "easy", [(488, 905), (525, 920), (560, 950), (572, 978), (550, 1025), (490, 1070), (462, 1110), (475, 1150), (490, 1195), (475, 1240), (430, 1300),
                            (410, 1370), (415, 1430), (385, 1475), (320, 1520), (250, 1535), (190, 1545), (125, 1553)], 0.55),
]
lifts = [lift(hill, "雙人吊椅", "pair", BOTTOM, TOP)]

sx, sz = hill.metres(STATION)
station = [[sx - 14, sz - 9], [sx + 14, sz - 9], [sx + 14, sz + 9], [sx - 14, sz + 9]]
buildings = [{"points": station, "height": 9, "wall": "#eef0ec", "roof": "#9a4a3c"}]
# The two names on the official map, shown from the whole view on: the ropeway's
# upper station (5th) and the head of the chairlift (7th).
places = [{"at": [sx, sz], "name": "黑岳驛（5合目）", "up": 18, "priority": 0},
          {"at": [bx, bz], "name": "7合目", "up": 22, "priority": 0}]
finish(hill, "kurodake", runs, lifts, buildings=buildings, places=places, view=view(hill, lifts, [sx, sz], 420))
