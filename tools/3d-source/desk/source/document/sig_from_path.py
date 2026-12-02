"""Signature image + a hand-written pen route (cursive order) -> 'pen time' map.
Each stroke is a list of waypoints (image px); between waypoints the pen follows the ink's centre
line (shortest route on the skeleton), so the letter shapes stay exactly those of the image while
the ORDER and DIRECTION are the ones a person signing would use. Retraced stretches lay no new ink.
Output PNG (opaque): R,G = 16-bit time (0..1), B = ink coverage.
usage: sig_from_path.py signature.png out.png [width]"""
import sys
import numpy as np
from PIL import Image
from skimage.morphology import skeletonize
from scipy.ndimage import binary_closing, distance_transform_edt, gaussian_filter1d
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import dijkstra

# ---- the pen route for "Emma Hudson" (source image px, 1326 x 452)
STROKES = [
  # E: inner hook -> up and round the top -> down the back -> waist loop -> down into the lower bowl -> tail
  [(128,165),(205,95),(240,68),(150,90),(60,150),(35,185),(45,205),(100,203),(160,190),(130,200),(70,250),(10,298),(60,300),(185,245)],
  # m m a (one stroke): lead-in stem, humps down/up, then the a: up into the bowl, round it, stem, tail
  [(241,191),(222,229),(245,220),(264,215),(266,205),(265,222),(280,218),(299,211),(312,193),(299,211),(297,249),
   (320,240),(344,226),(362,191),(344,226),(370,222),(385,214),(386,222),(400,219),(419,211),(434,195),(419,211),(415,247),
   (440,246),(452,241),(475,222),(491,211),(493,205),(470,215),(452,241),(475,222),(491,211),(502,209),(520,191),(502,209),(504,243),(530,228),(560,207)],
  # H left stem: lead-in, up to the top, long down-stroke, loop at the foot, sweep up through to the top right
  [(735,142),(760,90),(779,59),(740,120),(700,175),(668,205),(630,270),(600,333),(620,325),(660,290),(700,258),(757,198),(777,184),(840,120),(887,68),(950,4)],
  # H right stem: back down from the top, all the way through the descender
  [(950,4),(887,68),(860,115),(825,178),(800,220),(750,300),(700,445)],
  # H cross-bar: left to right, ending in the small hook
  [(582,222),(620,216),(668,205),(720,196),(760,190),(810,183),(837,190),(827,207)],
  # u d s o n (one stroke)
  [(871,196),(860,220),(850,242),(880,234),(904,217),(915,197),(904,217),(904,235),(936,233),
   (970,210),(1000,190),(970,210),(936,233),(926,259),(960,230),(1000,195),(1026,180),(1065,115),(1102,50),(1065,115),(1026,180),(1012,220),(1000,258),(1020,255),(1074,216),
   (1088,190),(1099,170),(1088,190),(1072,217),(1084,245),(1060,265),(1040,281),(1060,265),(1084,245),(1115,230),(1146,217),(1155,210),(1146,217),(1140,240),(1135,258),(1160,252),(1176,220),(1165,213),(1155,210),(1165,213),(1176,220),(1218,211),
   (1232,199),(1218,211),(1210,241),(1240,222),(1265,212),(1271,245),(1300,236),(1324,211)],
]
LIFT = 0.05          # pen-lift pause between strokes, as a fraction of the drawing time

src, dst = sys.argv[1], sys.argv[2]
OW = int(sys.argv[3]) if len(sys.argv) > 3 else 1100
rgba = np.asarray(Image.open(src).convert('RGBA')).astype(np.float32) / 255
a = (1 - rgba[..., :3].mean(-1)) * rgba[..., 3]
H0, W0 = a.shape
sk = skeletonize(binary_closing(a > 0.5, iterations=1))
ys, xs = np.nonzero(sk); n = len(ys)
idx = -np.ones(sk.shape, int); idx[ys, xs] = np.arange(n)
r, c, w = [], [], []
for dy, dx in [(0,1),(1,0),(1,1),(1,-1)]:
    y2, x2 = ys + dy, xs + dx
    ok = (y2 >= 0) & (y2 < H0) & (x2 >= 0) & (x2 < W0)
    j = np.full(n, -1); j[ok] = idx[y2[ok], x2[ok]]
    m = j >= 0
    r += list(np.arange(n)[m]); c += list(j[m]); w += [np.hypot(dy, dx)] * int(m.sum())
G = coo_matrix((w + w, (r + c, c + r)), shape=(n, n)).tocsr()
snap = lambda p: int(np.argmin((xs - p[0]) ** 2 + (ys - p[1]) ** 2))
def route(i, j):
    _, pred = dijkstra(G, indices=i, return_predecessors=True)
    out = [j]
    while out[-1] != i:
        k = pred[out[-1]]
        if k < 0: raise SystemExit(f'no ink path between waypoints at ({xs[i]},{ys[i]}) and ({xs[j]},{ys[j]})')
        out.append(k)
    return out[::-1]
paths = []
for S in STROKES:
    nodes = [snap(p) for p in S]
    for (p, q), (pi, qi) in zip(zip(S, S[1:]), zip(nodes, nodes[1:])):
        if np.hypot(xs[pi] - p[0], ys[pi] - p[1]) > 9: print('waypoint far from ink:', p)
    seq = [nodes[0]]
    for u, v in zip(nodes, nodes[1:]): seq += route(u, v)[1:]
    paths.append(np.array(seq))
# pen timing: arc length, slower through tight turns and reversals
T = 0.0; tt = []
for P in paths:
    X = np.stack([xs[P], ys[P]], 1).astype(float)
    ds = np.r_[0, np.hypot(*np.diff(X, axis=0).T)]
    v = np.diff(gaussian_filter1d(X, 2.5, axis=0), axis=0)
    ang = np.unwrap(np.arctan2(v[:, 1], v[:, 0])) if len(v) > 1 else np.zeros(1)
    curv = gaussian_filter1d(np.r_[0, np.abs(np.diff(ang)), 0][:len(X)], 2) if len(v) > 1 else np.zeros(len(X))
    t = T + np.cumsum(ds * (1 + 3.0 * curv)); tt.append(t); T = t[-1]
draw_T = T; T = 0.0; times = []
for k, t in enumerate(tt):          # add the lifts
    times.append(t + k * LIFT * draw_T)
total = times[-1][-1]
# each ink pixel belongs to the stroke whose pen line is nearest; where lines cross (a tie within ~1 px)
# the EARLIER stroke wins, so a stem is never left with a gap waiting for the cross-bar drawn later
ink = a > 0.08
D, Tm = [], []
for P, t in zip(paths, times):
    tm = np.full(sk.shape, np.inf, np.float32)
    for p, ti in zip(P, t):
        if ti < tm[ys[p], xs[p]]: tm[ys[p], xs[p]] = ti
    d, (iy, ix) = distance_transform_edt(~np.isfinite(tm), return_indices=True)
    D.append(d.astype(np.float32)); Tm.append(tm[iy, ix])
D, Tm = np.stack(D), np.stack(Tm)
dmin = D.min(0)
full = np.where(D <= dmin[None] + 0.6, Tm, np.inf).min(0) / total
pad = 12; yy, xx = np.nonzero(a > 0.08)
y0, y1, x0, x1 = max(0, yy.min() - pad), yy.max() + pad, max(0, xx.min() - pad), xx.max() + pad
full, cov = full[y0:y1, x0:x1], a[y0:y1, x0:x1]
OH = round(full.shape[0] * OW / full.shape[1])
t16 = np.asarray(Image.fromarray((full * 65535).astype(np.uint16)).resize((OW, OH), Image.NEAREST)).astype(np.uint32)
cv = np.asarray(Image.fromarray((np.clip(cov, 0, 1) * 255).astype(np.uint8)).resize((OW, OH), Image.LANCZOS))
out = np.zeros((OH, OW, 4), np.uint8)
out[..., 0] = t16 >> 8; out[..., 1] = t16 & 255; out[..., 2] = cv; out[..., 3] = 255
Image.fromarray(out, 'RGBA').save(dst, optimize=True)
print('strokes', len(paths), 'size', OW, OH, 'aspect', round(OW / OH, 3))
