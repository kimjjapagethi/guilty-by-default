"""
Texture preparation for the 3D envelope.
Inputs : the two original images (envelope photo, letter scan)
Outputs: public/assets/*  (+ geometry.json with measured geometry in envelope pixel space)
All measurements are in pixels of the envelope crop (2576 x 1722, origin top-left).
"""
import sys, json, math
import numpy as np, cv2
from PIL import Image
from scipy.ndimage import gaussian_filter, gaussian_filter1d, median_filter, map_coordinates

ENV_SRC, LET_SRC, OUT = sys.argv[1], sys.argv[2], sys.argv[3]
rng = np.random.default_rng(7)

def save_jpg(a, name, q=93):
    Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).save(f'{OUT}/{name}', quality=q, subsampling=0)
def save_png(a, name):
    Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).save(f'{OUT}/{name}', optimize=True)

# ------------------------------------------------------------------ envelope crop
env_full = np.asarray(Image.open(ENV_SRC).convert('RGB')).astype(np.float32)
Y0, Y1 = 3, 1725                        # paper rows (white scan border removed)
env = env_full[Y0:Y1].copy()            # 1722 x 2576
H, W = env.shape[:2]
# top/bottom border rows carry scanner edge shading -> replicate inner rows
env[0:6] = env[6]; env[-5:] = env[-6]

# ------------------------------------------------------------------ measured geometry (px)
# flap edges measured from the cast-shadow minimum (see analysis): x = a + b*(y_full-150)
def flapL_x(y):  return 42 + 3 + 0.9725 * (y + Y0 - 150)
def flapR_x(y):  return 2532 - 3 - 0.9857 * (y + Y0 - 150)
# intersection (tip) in crop coords
t = (2532 - 3 - 42 - 3) / (0.9725 + 0.9857); tip_y = 150 + t - Y0; tip_x = 45 + 0.9725 * t
seal_c = (1287.0, 1205.0 - Y0)          # seal centre in crop px (refined below)

geo = dict(W=W, H=H, tip=[tip_x, tip_y])
# Flap outline: straight top edge, near-vertical short sides that round into the diagonals,
# rounded tip (hidden under the seal).
def flap_poly(n_corner=24, tip_r=38):
    pts = [(0.0, 0.0), (W, 0.0)]
    # right side: vertical to y=40 then quadratic into diagonal
    yR = 150 - Y0 + (2532 - W) / -0.9857 * -1  # y where right diagonal hits x=W
    yR = (2532 - W) / 0.9857 + 150 - Y0
    p0 = (W, max(yR - 70, 20)); p2 = (flapR_x(yR + 60), yR + 60); p1 = (W, yR)
    for i in range(n_corner + 1):
        s = i / n_corner
        pts.append(((1-s)**2*p0[0] + 2*(1-s)*s*p1[0] + s*s*p2[0], (1-s)**2*p0[1] + 2*(1-s)*s*p1[1] + s*s*p2[1]))
    # tip rounding
    dirR = np.array([tip_x - p2[0], tip_y - p2[1]]); dirR /= np.linalg.norm(dirR)
    dirL = np.array([tip_x - flapL_x(100), tip_y - 100]); dirL /= np.linalg.norm(dirL)
    a = np.array([tip_x, tip_y]) - dirR * tip_r * 1.6
    b = np.array([tip_x, tip_y]) - dirL * tip_r * 1.6
    for i in range(n_corner + 1):
        s = i / n_corner
        q = (1-s)**2*a + 2*(1-s)*s*np.array([tip_x, tip_y]) + s*s*b
        pts.append((q[0], q[1]))
    yL = (0 - 42) / 0.9725 + 150 - Y0
    p0 = (flapL_x(yL + 60), yL + 60); p1 = (0.0, yL); p2 = (0.0, max(yL - 70, 20))
    for i in range(n_corner + 1):
        s = i / n_corner
        pts.append(((1-s)**2*p0[0] + 2*(1-s)*s*p1[0] + s*s*p2[0], (1-s)**2*p0[1] + 2*(1-s)*s*p1[1] + s*s*p2[1]))
    return pts
FLAP = flap_poly()
# Pocket pieces (all hidden edges sit under the flap; visible edges follow the photo)
#   bottom-flap visible edges: (0,1717)->(710,842) and (2576,1717)->(1855,842)  [crop px]
def lerp(p, q, s): return (p[0] + (q[0]-p[0])*s, p[1] + (q[1]-p[1])*s)
BL0, BL1 = (0.0, H - 4.0), (710.0, 842.0)
BR0, BR1 = (W, H - 4.0), (1855.0, 842.0)
def ext(p, q, k):  # extend segment p->q past q by factor k of its length
    return (q[0] + (q[0]-p[0])*k, q[1] + (q[1]-p[1])*k)
bl_end = ext(BL0, BL1, 0.035); br_end = ext(BR0, BR1, 0.035)
# bottom flap top edge: gentle curve under the flap
mid = (tip_x, 985.0)
BOTTOM = [BL0, bl_end]
for i in range(1, 24):
    s = i / 24
    q = ((1-s)**2*bl_end[0] + 2*(1-s)*s*mid[0] + s*s*br_end[0], (1-s)**2*bl_end[1] + 2*(1-s)*s*(mid[1]+40) + s*s*br_end[1])
    BOTTOM.append(q)
BOTTOM += [br_end, BR0]
SIDE_L = [(0.0, 42.0), (805.0, 842.0), (0.0, H - 2.0)]
SIDE_R = [(W, 42.0), (W - 805.0, 842.0), (W, H - 2.0)]
geo.update(flap=FLAP, bottom=BOTTOM, sideL=SIDE_L, sideR=SIDE_R)

def poly_mask(poly, shape=(H, W), scale=1.0):
    m = np.zeros(shape, np.uint8)
    cv2.fillPoly(m, [np.round(np.array(poly) * scale * 8).astype(np.int32)], 1, lineType=cv2.LINE_AA, shift=3)
    return m.astype(bool)
flap_m = poly_mask(FLAP)
pocket_m = ~flap_m

# ------------------------------------------------------------------ seal outline
seal_r = 300
sx0, sy0 = int(seal_c[0]) - seal_r, int(seal_c[1]) - seal_r
crop = env[sy0:sy0+2*seal_r, sx0:sx0+2*seal_r].copy()
Rc = cv2.GaussianBlur(crop[..., 0], (0, 0), 1.2); Gc = cv2.GaussianBlur(crop[..., 1], (0, 0), 1.2)
ccx, ccy = 300.0, 297.0 + 0.0
N = 720; rs = np.arange(295, 170, -0.5)
rad = []
for i in range(N):
    th = 2*math.pi*i/N
    xs = ccx + rs*math.cos(th); ys = ccy + rs*math.sin(th)
    R = map_coordinates(Rc, [ys, xs], order=1); G = map_coordinates(Gc, [ys, xs], order=1)
    waxy = (R < 118) | (G > 70); f = rs[-1]
    for j in range(len(rs) - 4):
        if waxy[j:j+4].all(): f = rs[j]; break
    rad.append(f)
rad = median_filter(np.array(rad), size=15, mode='wrap')
base = 245.0
dev = np.clip(rad - median_filter(rad, size=121, mode='wrap'), -3, 3)
rad = gaussian_filter1d(np.clip(base + dev + 1.5*np.sin(np.linspace(0, 6*np.pi, N) + 0.7), 238, 251), 3, mode='wrap')
seal_center_crop = (sx0 + ccx, sy0 + ccy)
geo['seal'] = dict(cx=seal_center_crop[0], cy=seal_center_crop[1], r=[round(float(v), 2) for v in rad])
seal_mask_full = np.zeros((H, W), np.uint8)
ths = np.linspace(0, 2*np.pi, N, endpoint=False)
pts = np.stack([seal_center_crop[0] + rad*np.cos(ths), seal_center_crop[1] + rad*np.sin(ths)], 1)
cv2.fillPoly(seal_mask_full, [np.round(pts*8).astype(np.int32)], 1, lineType=cv2.LINE_AA, shift=3)
seal_mask_full = seal_mask_full.astype(bool)

# ------------------------------------------------------------------ paper synthesis
def flatten(img, sigma=50):
    low = np.stack([gaussian_filter(img[..., c], sigma) for c in range(3)], -1)
    return img / np.maximum(low, 1) * low.reshape(-1, 3).mean(0)

def synth_paper(src, rects, size, patch=192, seed=1):
    r = np.random.default_rng(seed)
    flat = flatten(src)
    acc = np.zeros((size[0], size[1], 3), np.float32); wacc = np.zeros(size, np.float32)
    win = np.outer(np.hanning(patch), np.hanning(patch)).astype(np.float32) + 1e-3
    step = patch // 3
    for y in range(-patch//2, size[0], step):
        for x in range(-patch//2, size[1], step):
            rx0, ry0, rx1, ry1 = rects[r.integers(len(rects))]
            sx = r.integers(rx0, rx1 - patch); sy = r.integers(ry0, ry1 - patch)
            p = flat[sy:sy+patch, sx:sx+patch]
            if r.random() < 0.5: p = p[:, ::-1]
            y0, x0 = max(y, 0), max(x, 0); y1, x1 = min(y+patch, size[0]), min(x+patch, size[1])
            acc[y0:y1, x0:x1] += p[y0-y:y1-y, x0-x:x1-x] * win[y0-y:y1-y, x0-x:x1-x, None]
            wacc[y0:y1, x0:x1] += win[y0-y:y1-y, x0-x:x1-x]
    out = acc / wacc[..., None]
    # restore fibre contrast lost by averaging
    hp_src = flat - np.stack([gaussian_filter(flat[..., c], 4) for c in range(3)], -1)
    low = np.stack([gaussian_filter(out[..., c], 4) for c in range(3)], -1)
    hp = out - low
    hp *= hp_src.std() / max(hp.std(), 1e-3)
    return low + hp

CLEAN = [(600, 110, 1950, 560), (300, 1350, 900, 1700), (1700, 1350, 2300, 1700)]   # clean paper areas (crop px)
paper = synth_paper(env, CLEAN, (H, W), seed=3)
paper_mean = np.median(paper.reshape(-1, 3), 0)

def masked_low(img, w, sigma):
    num = np.stack([gaussian_filter(img[..., c] * w, sigma) for c in range(3)], -1)
    den = gaussian_filter(w.astype(np.float32), sigma)[..., None]
    return num / np.maximum(den, 1e-4)

def fill_region(img, region, valid, sigma=45):
    """replace `region` by synthesized paper whose low-frequency colour is interpolated from `valid` pixels"""
    low = masked_low(img, valid.astype(np.float32), sigma)
    # iterate to propagate colour deep into big holes
    gmean = np.median(img[valid], 0)
    for s in (90, 180, 360):
        low2 = masked_low(img, valid.astype(np.float32), s)
        hole = gaussian_filter(valid.astype(np.float32), sigma) < 0.05
        low[hole] = low2[hole]
    den = gaussian_filter(valid.astype(np.float32), 360)
    low[den < 1e-3] = gmean
    fill = low * (paper / paper_mean)
    feather = gaussian_filter(region.astype(np.float32), 6)[..., None]
    return img * (1 - feather) + fill * feather

# ------------------------------------------------------------------ flap texture (seal + its shadow removed)
seal_zone = cv2.dilate(seal_mask_full.astype(np.uint8), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (101, 101))).astype(bool)
flap_valid = flap_m & ~seal_zone & (cv2.distanceTransform(flap_m.astype(np.uint8), cv2.DIST_L2, 5) > 12)
flap_tex = fill_region(env, seal_zone | ~flap_m, flap_valid)
# keep the photo pixels right at the visible flap edge untouched
save_jpg(flap_tex, 'envelope_flap.jpg')

# ------------------------------------------------------------------ pocket texture
# remove the flap's cast shadow (re-created by the real-time light) and seal shadow
d_out = cv2.distanceTransform((~flap_m).astype(np.uint8), cv2.DIST_L2, 5)
lum = env @ np.array([0.3, 0.59, 0.11], np.float32)
far_ok = pocket_m & ~seal_zone & (d_out > 110) & (d_out < 260)
ref = np.median(lum[far_ok])
prof = np.ones(120)
for d in range(120):
    sel = pocket_m & ~seal_zone & (np.abs(d_out - d) < 0.75)
    if sel.sum() > 200: prof[d] = np.median(lum[sel]) / ref
prof = np.minimum(gaussian_filter1d(prof, 1.5), 1.0); prof[60:] = 1.0
geo['flapShadowProfile'] = [round(float(v), 3) for v in prof[:60:2]]
corr = np.interp(d_out, np.arange(120), prof)
band = pocket_m & (d_out < 52)
# keep the bright bottom-flap edge highlights that cross the band
lines = np.zeros((H, W), np.uint8)
cv2.line(lines, (int(BL0[0]), int(BL0[1])), (int(bl_end[0]), int(bl_end[1])), 1, 9)
cv2.line(lines, (int(BR0[0]), int(BR0[1])), (int(br_end[0]), int(br_end[1])), 1, 9)
band &= ~lines.astype(bool)
pocket_valid = pocket_m & ~seal_zone & (d_out > 58)
pocket_tex = fill_region(env, seal_zone | flap_m | band, pocket_valid, sigma=40)
# continue the bright bottom-flap edge line a little under the flap
save_jpg(pocket_tex, 'envelope_pocket.jpg')

# inner paper (back panel interior, flap underside, pocket reverse): fibres from the photo, uniform tone
inner = paper / paper_mean * (paper_mean * np.array([0.93, 0.92, 0.94]))
save_jpg(inner[:1024, :1024 + 512], 'envelope_inner.jpg')
# paper normal map from fibre luminance (very subtle; real paper relief, not baked light)
def normal_from_height(h, strength):
    gx = cv2.Sobel(h, cv2.CV_32F, 1, 0, ksize=3); gy = cv2.Sobel(h, cv2.CV_32F, 0, 1, ksize=3)
    n = np.stack([-gx*strength, gy*strength, np.ones_like(h)], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    return (n * 0.5 + 0.5) * 255
pl = (paper @ np.array([0.3, 0.59, 0.11], np.float32))[:1024, :1024]
pl = (pl - gaussian_filter(pl, 6)) / 255.0
save_png(normal_from_height(gaussian_filter(pl, 0.8), 6.0), 'paper_normal.png')

# ------------------------------------------------------------------ wax seal
S = 2*seal_r
sc = env[sy0:sy0+S, sx0:sx0+S].copy()
yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
dx, dy = xx - ccx, yy - ccy
rr = np.hypot(dx, dy); th = np.mod(np.arctan2(dy, dx), 2*np.pi)
Rth = np.interp(th, np.linspace(0, 2*np.pi, N, endpoint=False), rad, period=2*np.pi)
rn = rr / Rth                                   # 0 centre .. 1 outline
# --- radial wax profile (in "px" height units; later scaled to world)
R_FIELD, R_RIDGE = 0.765, 0.86
prof_h = np.zeros_like(rn)
field = rn < R_FIELD
prof_h[field] = 0.50
wall = (rn >= R_FIELD) & (rn < R_RIDGE)
s = (rn[wall] - R_FIELD) / (R_RIDGE - R_FIELD)
prof_h[wall] = 0.50 + 0.50 * (0.5 - 0.5*np.cos(np.pi*s))**0.8
out = (rn >= R_RIDGE) & (rn < 1.0)
s = (rn[out] - R_RIDGE) / (1.0 - R_RIDGE)
prof_h[out] = 1.0 * np.sqrt(np.clip(1 - s**2.2, 0, 1)) ** 0.9
# --- emblem: the stamp left GROOVES (intaglio lines). Under the top light a groove reads as a dark upper
#     wall + a bright lower lip. We detect that pair, build a clean groove mask and give it a real U-profile.
L = sc @ np.array([0.4, 0.45, 0.15], np.float32)
inside = rn < 0.70
kern = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (13, 13))
bh = cv2.morphologyEx(L, cv2.MORPH_BLACKHAT, kern); tph = cv2.morphologyEx(L, cv2.MORPH_TOPHAT, kern)
dark = (bh > 6) & inside
dark_up = np.zeros_like(dark); dark_up[3:] = cv2.dilate(dark.astype(np.uint8), np.ones((7, 5), np.uint8))[:-3].astype(bool)
groove = (dark | ((tph > 6) & inside & dark_up)).astype(np.uint8)
groove = cv2.morphologyEx(groove, cv2.MORPH_CLOSE, np.ones((3, 3), np.uint8))
n_l, lab, stt, _ = cv2.connectedComponentsWithStats(groove)
keep = np.zeros_like(groove)
for i in range(1, n_l):
    if stt[i, 4] > 40: keep[lab == i] = 1
groove = (gaussian_filter(keep.astype(np.float32), 1.4) > 0.42).astype(np.float32)   # smooth, rounded stroke edges
cv2.imwrite('/tmp/groove.png', (groove*255).astype(np.uint8))
g_prof = gaussian_filter(groove, 2.3)
g_prof = np.clip(g_prof / max(g_prof.max(), 1e-6) * 1.6, 0, 1)
emb = -g_prof                                     # depth (negative = into the wax)
height = prof_h + 0.12 * emb * (rn < R_FIELD)
# micro surface irregularity of hand-poured wax
noise = gaussian_filter(rng.standard_normal((S, S)).astype(np.float32), 6); noise /= noise.std()
height += 0.004 * noise * (rn < 1)
height[rn >= 1.0] = 0
geo['sealHeight'] = dict(field=R_FIELD, ridge=R_RIDGE)
# geometry gets the broad form (profile + softened emblem); the normal map carries only fine detail
geo_h = prof_h + 0.12 * gaussian_filter(emb, 2.0) * (rn < R_FIELD)
geo_h[rn >= 1.0] = 0
save_png(np.clip(geo_h / 1.15, 0, 1) * 255, 'wax_height.png')
detail = height - gaussian_filter(prof_h, 1.0)
nrm = normal_from_height(gaussian_filter(detail.astype(np.float32), 0.6) * 255.0 / 1.15, 0.03)
save_png(nrm, 'wax_normal.png')
# --- albedo: photo crop, lightly de-lit with the reconstructed form, specular hot-spots compressed
full_n = normal_from_height(gaussian_filter(height.astype(np.float32), 1.0) * 255.0 / 1.15, 0.03) / 255.0 * 2 - 1
l3 = np.array([0.1, 0.78, 0.62]); l3 /= np.linalg.norm(l3)
ndl = np.clip(full_n[..., 0]*l3[0] + full_n[..., 1]*l3[1] + full_n[..., 2]*l3[2], 0, 1)
shade = 0.5 + 0.5 * ndl / l3[2]
alb = sc / (gaussian_filter(shade, 1.0)[..., None] ** 0.35)
lum_s = alb @ np.array([0.3, 0.59, 0.11], np.float32)
k = np.clip((lum_s - 95) / 70, 0, 1)[..., None]
alb = alb * (1 - 0.55*k) + np.array([112, 50, 60]) * 0.55 * k
# keep wax hue: pull desaturated crevice pixels back toward the wax red
mean_col = np.median(alb[rn < 0.7], 0)
lum2 = (alb @ np.array([0.3, 0.59, 0.11], np.float32))[..., None]
ratio = mean_col / (mean_col @ np.array([0.3, 0.59, 0.11]))
alb = alb * 0.75 + (lum2 * ratio) * 0.25
# outside the outline: replicate edge colour (prevents dark fringes from mip/linear filtering)
edge_col = np.median(alb[(rn > 0.93) & (rn < 0.98)], 0)
blend = np.clip((rn - 0.985) / 0.03, 0, 1)[..., None]
alb = alb * (1 - blend) + edge_col * blend
save_png(alb, 'wax_albedo.png')
# roughness: rim slightly glossier than the stamped field
rough = np.full((S, S), 0.30, np.float32)
rough[rn < R_FIELD] = 0.46
rough = gaussian_filter(rough, 4)
save_png(rough * 255, 'wax_roughness.png')
geo['sealTex'] = dict(size=S, x0=sx0, y0=sy0, cx=ccx, cy=ccy)

# ------------------------------------------------------------------ letter
let = np.asarray(Image.open(LET_SRC).convert('RGB')).astype(np.float32)
let = let[:2569]                     # remove white scanner strip + edge line at the bottom
let[-3:] = let[-4]
LH, LW = let.shape[:2]
save_jpg(let, 'letter_front.jpg', q=95)
# creases measured in the scan (row means of the blank margins)
geo['letter'] = dict(W=LW, H=LH, folds=[810, 1681])
# back side: remove ink (inpaint), mirror, keep faint show-through
ll = let @ np.array([0.3, 0.59, 0.11], np.float32)
ink = (ll < gaussian_filter(ll, 15) - 12).astype(np.uint8)
ink = cv2.dilate(ink, np.ones((7, 7), np.uint8))
half = cv2.resize(let.astype(np.uint8), (LW//2, LH//2), interpolation=cv2.INTER_AREA)
inkh = cv2.resize(ink, (LW//2, LH//2), interpolation=cv2.INTER_NEAREST)
inp = cv2.inpaint(half, inkh, 6, cv2.INPAINT_TELEA)
inp = cv2.resize(inp, (LW, LH), interpolation=cv2.INTER_CUBIC).astype(np.float32)
grain = let - np.stack([gaussian_filter(let[..., c], 2) for c in range(3)], -1)
grain[ink.astype(bool)] = 0
back = inp + grain * 0.8
show = gaussian_filter(1 - ink.astype(np.float32), 1.5)
back = back * (0.985 + 0.015 * show[..., None])
back = back[:, ::-1]
save_jpg(back, 'letter_back.jpg', q=90)

json.dump(geo, open(f'{OUT}/geometry.json', 'w'))
print('done', W, H, 'tip', tip_x, tip_y, 'seal', seal_center_crop)
