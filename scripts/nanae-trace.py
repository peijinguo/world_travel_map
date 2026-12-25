"""Puts the Nanae runs where the resort's own 2026-27 trail map draws them.

The map is an artist's panorama. A camera is fitted to it through the lift
stations and the Peak Cafe, what the artist bent is taken up by a thin-plate
spline held to those points and to the three straight lifts, and each run, read
off the picture, is then laid on the ground that shows at those pixels. So the
runs keep the map's shapes, junctions and sides of the lifts.
Run by hand: python3 scripts/nanae-trace.py (writes scripts/nanae-runs.json).
"""
import json, math
import numpy as np
from ski3d import height

O = (140.7567, 41.9720)
def world(lon, lat):
    return np.array([(lon - O[0]) * 82800, (lat - O[1]) * 111130, height(lon, lat)])

# pixels in the 2000x1600 view of the official map
CTRL = [((578,1272),(140.74686,41.98637)), ((1512,295),(140.76625,41.96163)), ((505,1262),(140.74738,41.98671)),
        ((873,900),(140.75404,41.97950)), ((1292,782),(140.75667,41.97181)), ((1670,283),(140.76509,41.95814)),
        ((1423,282),(140.76700,41.96208))]
P = np.array([world(*g) for _, g in CTRL]); Q = np.array([p for p, _ in CTRL], float)

def project(v, X):
    cx, cy, cz, yaw, pitch, roll, f, u0, v0 = v
    fwd = np.array([math.sin(yaw)*math.cos(pitch), math.cos(yaw)*math.cos(pitch), math.sin(pitch)])
    right = np.array([math.cos(yaw), -math.sin(yaw), 0]); up = np.cross(right, fwd)
    r = right*math.cos(roll) + up*math.sin(roll); u = up*math.cos(roll) - right*math.sin(roll)
    d = X - np.array([cx, cy, cz]); z = d @ fwd
    return np.stack([u0 + f*(d @ r)/z, v0 - f*(d @ u)/z], -1)

def fit(start):
    v = np.array(start, float); lam = 1.0
    prior = np.array([1e9,1e9,1e9,1e9,1e9,0.15,1e9,200,200]); mid = np.array([0,0,0,0,0,0,0,1000,700])
    def res(v):
        return np.concatenate([(project(v, P) - Q).ravel(), (v - mid)/prior*10])
    for _ in range(300):
        r = res(v); J = np.zeros((len(r), 9))
        for k in range(9):
            h = [1,1,1,1e-5,1e-5,1e-5,0.1,0.1,0.1][k]; w = v.copy(); w[k] += h; J[:,k] = (res(w)-r)/h
        A = J.T@J; step = np.linalg.solve(A + lam*np.diag(np.diag(A)+1e-9), -J.T@r)
        if np.sum(res(v+step)**2) < np.sum(r**2): v += step; lam *= 0.5
        else: lam *= 4
    return v, np.sum(res(v)**2)

best = None
for yaw in (140, 150, 160, 170):
    for dist in (3000, 5000, 9000):
        a = math.radians(yaw)
        for high in (900, 2000):
            try: v, e = fit([-dist*math.sin(a), -dist*math.cos(a), high, a, -0.2, 0, dist*0.6, 1000, 700])
            except Exception: continue
            if np.all(np.isfinite(v)) and v[6] > 0 and (best is None or e < best[1]): best = (v, e)
V = best[0]
# Points along each lift belong on the straight line the map draws for it.
with open("public/ski-map/japan-ski.geojson", encoding="utf-8") as f:
    OSM = json.load(f)["features"]
LIFTS = {"七飯ゴンドラ": (0, 1), "七飯第1ペアリフト": (2, 3), "七飯第1高速リフト": (4, 5)}
for feature in OSM:
    name = feature["properties"].get("name")
    if name not in LIFTS:
        continue
    i, j = LIFTS[name]
    c = feature["geometry"]["coordinates"]
    seen = project(V, np.array([world(*p) for p in c]))
    along = seen[-1] - seen[0]
    for t in (0.15, 0.3, 0.45, 0.6, 0.75, 0.88):
        k = t * (len(c) - 1)
        a, b = c[int(k)], c[int(k) + 1]
        at = (a[0] + (b[0] - a[0]) * (k % 1), a[1] + (b[1] - a[1]) * (k % 1))
        share = float((project(V, world(*at)[None])[0] - seen[0]) @ along / (along @ along))
        CTRL.append((tuple(Q[i] + share * (Q[j] - Q[i])), at))
P = np.array([world(*g) for _, g in CTRL]); Q = np.array([p for p, _ in CTRL], float)
RES = Q - project(V, P)
# What the artist bent is taken up by a thin-plate spline through the stations.
def U(r): return np.where(r > 0, r*r*np.log(r + 1e-12), 0)
S = project(V, P); n = len(S)
K = U(np.linalg.norm(S[:,None]-S[None], axis=2)/500) + 0.004*np.eye(n); A = np.hstack([np.ones((n,1)), S/500])
W = np.linalg.solve(np.block([[K, A],[A.T, np.zeros((3,3))]]), np.vstack([RES, np.zeros((3,2))]))
def onmap(lonlat):
    s = project(V, np.array([world(*p) for p in lonlat]))
    k = U(np.linalg.norm(s[:,None]-S[None], axis=2)/500)
    return s + k @ W[:n] + np.hstack([np.ones((len(s),1)), s/500]) @ W[n:]


# Pixels on the map scaled to 2000x1600. J1 is the middle junction, J2 where
# the family course starts.
J1, J2, FOOT = (1138, 696), (995, 702), (1292, 777)
TRACES = {
    "e_ridge": [(1668,285),(1590,289),(1512,297),(1450,310),(1410,322),(1390,345),(1372,372),(1345,395),(1318,412),(1265,428),(1235,436)],
    "e_down": [(1235,436),(1195,458),(1170,485),(1156,515),(1147,548),(1140,580),(1132,620),(1129,655),J1],
    "h": [(1318,412),(1295,458),(1275,505),(1262,540),(1260,565),(1243,578),(1228,598),(1211,625),(1220,648),(1240,672),(1265,692),(1286,720),(1300,748),FOOT],
    "g": [(1668,285),(1695,305),(1692,318),(1668,333),(1645,351),(1624,372),(1612,398),(1604,428),(1597,468),(1592,510),(1583,548),(1570,583),(1553,612),(1533,642),(1508,672),(1480,701),(1448,731),(1413,755),(1374,771),(1340,776),FOOT],
    "g_top": [(1512,297),(1538,310),(1558,336),(1576,356),(1595,376),(1612,398)],
    "quad_link": [J1,(1183,716),(1207,733),(1236,746),(1265,756),FOOT],
    "d_top": [FOOT,(1262,776),(1240,781),(1223,794),(1210,815)],
    "d_join": [J1,(1170,735),(1190,760),(1204,788),(1211,815)],
    "d": [(1211,815),(1207,845),(1195,872),(1175,892),(1150,916),(1100,958),(1050,1000),(995,1047),(940,1098),(870,1145),(800,1190),(735,1220),(670,1248),(620,1262),(590,1262)],
    "west": [(1211,815),(1190,813),(1150,812),(1110,813),(1080,816),(1052,790)],
    "c_top": [J1,(1100,736),(1050,785),(1000,832),(960,870),(935,903)],
    "c": [(935,903),(900,944),(868,962),(842,985),(829,1014),(822,1045),(819,1076),(805,1097),(782,1111),(746,1122),(710,1141),(672,1173),(632,1213),(597,1250),(585,1265)],
    "f_top": [(1147,548),(1110,564),(1076,581),(1050,610),(1027,643),(1010,672),J2],
    "f_link": [J1,(1100,696),(1060,699),(1030,702),J2],
    "f_down": [J1,(1090,722),(1050,757),(1000,806),(950,851),(905,892),(873,903)],
    "b": [J2,(965,718),(930,736),(880,764),(820,800),(760,838),(700,860),(650,887),(605,916),(575,950),(563,1000),(562,1070),(565,1130),(556,1180),(540,1215),(518,1245)],
    "a": [(873,903),(836,925),(805,948),(770,956),(744,968),(724,990),(710,1018),(698,1046),(678,1075),(650,1105),(612,1139),(577,1169),(549,1196),(525,1235),(512,1258)],
}

# Where on the ground each pixel shows: every 6 m of the hill, projected.
WEST, EAST, SOUTH, NORTH = 140.7430, 140.7700, 41.9560, 41.9892
lons = np.arange(WEST, EAST, 6 / 82800)
lats = np.arange(SOUTH, NORTH, 6 / 111130)
ground = [(float(a), float(b)) for b in lats for a in lons]
screen = np.concatenate([onmap(ground[i:i + 4000]) for i in range(0, len(ground), 4000)])
space = np.array([world(*g) for g in ground])
depth = np.linalg.norm(space - V[:3], axis=1)


def lay(pixels):
    dense = []
    for (ax, ay), (bx, by) in zip(pixels, pixels[1:]):
        steps = max(1, round(math.hypot(bx - ax, by - ay) / 8))
        dense += [(ax + (bx - ax) * s / steps, ay + (by - ay) * s / steps) for s in range(steps)]
    dense.append(pixels[-1])
    # Of all the ground showing near each pixel, take the chain that stays
    # closest to the picture with the shortest way over the hill: a pixel on a
    # skyline also shows slopes far behind it.
    spots, costs, links = [], [], []
    for p in dense:
        off = np.linalg.norm(screen - p, axis=1)
        close = np.flatnonzero(off < max(12, off.min() + 4))
        close = close[np.argsort(off[close])][:600]
        here = 25 * off[close]
        if spots:
            step = np.linalg.norm(space[close][:, None] - space[spots[-1]][None], axis=2)
            # Squared, so one leap costs more than many short steps.
            total = costs[-1][None] + step + step ** 2 / 40
            links.append(np.argmin(total, axis=1))
            here = here + total.min(axis=1)
        spots.append(close)
        costs.append(here)
    k = int(np.argmin(costs[-1]))
    out = []
    for i in range(len(spots) - 1, -1, -1):
        out.append(ground[int(spots[i][k])])
        if i:
            k = int(links[i - 1][k])
    out.reverse()
    # Take the jitter of the 6 m grid out, keeping both ends.
    smooth = [out[0]] + [tuple(np.mean(out[max(0, i - 2):i + 3], axis=0)) for i in range(1, len(out) - 1)] + [out[-1]]
    return [[round(float(a), 6), round(float(b), 6)] for a, b in smooth]


runs = {name: lay(pixels) for name, pixels in TRACES.items()}
with open("scripts/nanae-runs.json", "w", encoding="utf-8") as f:
    json.dump(runs, f, separators=(",", ":"))
print("camera heading", round(math.degrees(V[3])), "pitch", round(math.degrees(V[4])))
