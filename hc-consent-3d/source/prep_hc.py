"""
Texture + geometry prep for the HC (Humanoid Company) document-envelope variants.
Envelope paper -> #D5EDF1, stamp / printed lines -> #4F838D, the white address label and its black text kept;
document keeps its own white paper and ink. Everything gets the same oil-paint surface as the other pieces
(brush relief from the oil swatch). No wax seal: the flap is glued.
usage: python3 prep_hc.py envelope.jpg document.jpg swatch.png OUT_assets_dir
"""
import sys, json, math, numpy as np, cv2
from PIL import Image
from scipy.ndimage import gaussian_filter, binary_fill_holes, map_coordinates
ENV, DOC, SW, A = sys.argv[1:5]
import os; os.makedirs(A, exist_ok=True)
rng = np.random.default_rng(3)
def blur3(a, s): return np.stack([gaussian_filter(a[..., c], s) for c in range(3)], -1)
lum = lambda a: a @ np.array([0.3, 0.59, 0.11], np.float32)
def save(a, n, q=93):
    im = Image.fromarray(np.clip(a * 255, 0, 255).astype(np.uint8))
    im.save(f'{A}/{n}', quality=q, subsampling=0) if n.endswith('.jpg') else im.save(f'{A}/{n}', optimize=True)
hexc = lambda h: np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)], np.float32) / 255
PAPER, INK = hexc('#D5EDF1'), hexc('#4F838D')

# ---------------- oil swatch -> brush modulation (same as the other pieces)
sw = np.asarray(Image.open(SW).convert('RGB')).astype(np.float32) / 255
sw = sw[40:-40, 40:-40]
def swatch_fit(W, H, flip=False, rot=False):
    s = sw.transpose(1, 0, 2) if rot else sw
    if flip: s = s[::-1, ::-1]
    h, w = s.shape[:2]; k = max(W / w, H / h)
    im = cv2.resize(s, (int(math.ceil(w * k)), int(math.ceil(h * k))), interpolation=cv2.INTER_CUBIC)
    y0 = (im.shape[0] - H) // 2; x0 = (im.shape[1] - W) // 2
    return im[y0:y0 + H, x0:x0 + W]
def tile_rows(W, H, scale=1.05, flip=False):
    im = cv2.resize(sw, (int(sw.shape[1] * scale * W / sw.shape[1]), int(sw.shape[0] * scale * W / sw.shape[1])), interpolation=cv2.INTER_CUBIC)
    reps, k = [], 0
    while sum(r.shape[0] for r in reps) < H: reps.append(im if k % 2 == 0 else im[::-1]); k += 1
    out = np.concatenate(reps, 0)[:H, :W]
    return out[:, ::-1] if flip else out
def detail_of(s):
    L = lum(s); return np.clip(L / np.maximum(gaussian_filter(L, 40), 1e-3) - 1, -0.35, 0.35)
def relief_of(s):
    l = lum(s); hp = gaussian_filter(l - gaussian_filter(l, 6), 0.8)
    return np.clip((hp - np.percentile(hp, 1)) / (np.percentile(hp, 99) - np.percentile(hp, 1) + 1e-6), 0, 1)

# ---------------- envelope: decompose into paper shading + ink coverage + label, then rebuild in the new colours
env = np.asarray(Image.open(ENV).convert('RGB')).astype(np.float32) / 255
H, W = env.shape[:2]                                     # 1821 x 2576
FB, MOUTH = 303.0, 185.0                                 # flap bottom edge, front-pocket edge (px)
L = lum(env)
paper_med = np.median(env[800:1400, 300:900].reshape(-1, 3), 0)
# white address label (neutral, bright) -> kept as it is
chroma_g = env[..., 1] - env[..., 0]
lab = ((chroma_g < 0.09) & (L > 0.78)).astype(np.uint8)
lab = cv2.morphologyEx(lab, cv2.MORPH_CLOSE, np.ones((25, 25), np.uint8))
n, cc, st, _ = cv2.connectedComponentsWithStats(lab)
label = np.zeros((H, W), bool)
if n > 1:
    k = 1 + np.argmax(st[1:, 4]); label = binary_fill_holes(cc == k)
label = cv2.erode(label.astype(np.uint8), np.ones((3, 3), np.uint8)).astype(bool)
labelS = gaussian_filter(label.astype(np.float32), 1.2)
# ink = printed teal (its red/green ratio drops far below the paper's; seams, folds and the flap's shadow
# only get darker, keeping the paper's ratio) -> those stay paper shading, not ink
Lp = gaussian_filter(L, 30)
rg = env[..., 0] / np.maximum(env[..., 1], 1e-3)
rg_paper = paper_med[0] / paper_med[1]
dark = (Lp - L) / np.maximum(Lp, 1e-3)
cov = np.clip((rg_paper - rg - 0.06) / 0.22, 0, 1) * np.clip((dark - 0.04) / 0.15, 0, 1) * (1 - labelS)
cov = gaussian_filter(cov, 0.6)
# along the closed flap's edge only the stamp is ink; a dark teal-ish edge shadow elsewhere is not
st_m = cv2.dilate(((cov > 0.35) & (np.arange(H)[:, None] > 120) & (np.arange(H)[:, None] < 460)).astype(np.uint8), np.ones((31, 31), np.uint8))
nst, lst, sst, _ = cv2.connectedComponentsWithStats(st_m)
stamp_box = np.zeros((H, W), bool)
if nst > 1:
    k = 1 + np.argmax(sst[1:, 4]); x, y, w, h = sst[k, :4]; stamp_box[y:y + h, x:x + w] = True
edge_rows = ((np.arange(H) > FB - 12) & (np.arange(H) < FB + 30))[:, None]
cov = np.where(edge_rows & ~stamp_box, 0.0, cov)
shade_rel = np.clip(gaussian_filter(L, 1.0) / np.maximum(gaussian_filter(L, 60), 1e-3), 0.78, 1.12)   # folds, edges, flap shadow
# under printed ink the paper shading is unknown: fill from around it
inkm = (cov > 0.04).astype(np.uint8)
shade_rel = np.where(inkm > 0, cv2.inpaint((np.clip(shade_rel, 0, 2) * 120).astype(np.uint8), cv2.dilate(inkm, np.ones((5, 5), np.uint8)), 5, cv2.INPAINT_TELEA).astype(np.float32) / 120, shade_rel)
def build(cov_, shade_rel_):
    paper = PAPER[None, None, :] * shade_rel_[..., None]
    out = paper * (1 - cov_[..., None]) + INK[None, None, :] * (0.85 + 0.15 * shade_rel_[..., None]) * cov_[..., None]
    # label: original pixels, its teal rule recoloured to the ink colour, black text untouched
    teal = ((env[..., 2] - env[..., 0]) > 0.08) & (L < 0.62) & label
    # label paper -> clean neutral white (keeps its slight shading), black text stays, teal rule -> ink colour
    Ll = L / max(float(np.median(L[label])) if label.any() else 1.0, 1e-3)
    labpix = np.clip(np.array([0.965, 0.968, 0.966], np.float32)[None, None, :] * np.minimum(Ll, 1.03)[..., None], 0, 1)
    txt = (L < 0.55) & label & ~teal
    labpix[txt] = env[txt]
    if teal.any(): labpix[teal] = INK * (L[teal][:, None] / max(L[teal].mean(), 1e-3))
    return out * (1 - labelS[..., None]) + labpix * labelS[..., None]
envC = build(cov, shade_rel)
# body under the flap is hidden in the photo: continue plain paper upward (no stamp ghost)
yy = np.arange(H)
src_rows = np.where(yy < FB - 3, 2 * (FB - 3) - yy, yy).astype(int)
plain_shade = gaussian_filter(np.where(inkm > 0, 1.0, shade_rel), 25)
hid = (yy[:, None] < FB - 3)          # only what the closed flap really covers: the stamp below its edge stays
bodyC = build(np.where(hid, 0.0, cov), np.where(hid, plain_shade[src_rows], shade_rel))
wv = np.clip((FB - 1 - yy) / 4.0, 0, 1)[:, None, None]
bodyC = envC * (1 - wv) + bodyC * wv

def flap_poly():
    def bez(p0, c, p1, n=14):
        return [((1-t)**2*p0[0]+2*(1-t)*t*c[0]+t*t*p1[0], (1-t)**2*p0[1]+2*(1-t)*t*c[1]+t*t*p1[1]) for t in np.linspace(0, 1, n)[1:]]
    pts = [(0.0, 0.0), (float(W), 0.0), (float(W) - 4.0, 4.0), (float(W) - 107.0, FB - 62)]
    pts += bez((float(W) - 107.0, FB - 62), (float(W) - 124.0, FB), (float(W) - 160.0, FB))
    pts += [(160.0, FB)]
    pts += bez((160.0, FB), (124.0, FB), (107.0, FB - 62))
    pts += [(4.0, 4.0)]
    return pts
FLAP = flap_poly()

# the photo's closed flap throws a thin shadow/highlight along its edge: remove it so the glued flap reads flush
# and the stamp printed across it stays one continuous print
band = np.zeros((H, W), np.uint8)
pts = np.array(FLAP, np.int32)
cv2.polylines(band, [pts], True, 1, thickness=13)
cv2.polylines(band, [pts + np.array([0, 11], np.int32)], True, 1, thickness=13)    # its shadow falls ~10 px below the edge
cv2.polylines(band, [pts + np.array([0, 21], np.int32)], True, 1, thickness=11)
band[:8, :] = 0                                                   # the top (hinge) edge is a fold, keep
band = band.astype(bool) & ~cv2.dilate(stamp_box.astype(np.uint8), np.ones((9, 9), np.uint8)).astype(bool)   # never touch the stamp
def heal(rgb):
    out = rgb.copy()
    m = cv2.dilate(band.astype(np.uint8), np.ones((3, 3), np.uint8))
    for c in range(3):
        ch = (np.clip(rgb[..., c], 0, 1) * 255).astype(np.uint8)
        out[..., c] = cv2.inpaint(ch, m, 6, cv2.INPAINT_TELEA).astype(np.float32) / 255
    # keep the printed ink that crosses the edge (inpainting would wash the stamp out there)
    inkband = (cov > 0.15)[..., None]
    return np.where(inkband, rgb, out)
envC = heal(envC); bodyC = heal(bodyC)

def oilify(img, s_mod, amt=0.26):
    base = cv2.bilateralFilter(img.astype(np.float32), 9, 0.05, 6)
    m = 1 + amt * detail_of(s_mod)[..., None]
    return np.clip(base * np.where(m > 1, 1 + (m - 1) * 0.6, m), 0, 1)        # strokes mostly as soft darker drags, little white clipping
s_env = swatch_fit(W, H)
save(oilify(envC, s_env), 'docenv_flap_paint.jpg'); save(oilify(bodyC, s_env), 'docenv_body_paint.jpg')   # one brushwork across flap and body
save(np.repeat(relief_of(s_env)[..., None], 3, -1), 'docenv_flap_brush.png')
save(np.repeat(relief_of(s_env)[..., None], 3, -1), 'docenv_body_brush.png')
plain = PAPER[None, None, :] * np.ones((1448, 1024, 3), np.float32) * shade_rel[900:2348:1, 300:1324][:1448, :1024, None] ** 0.3
innerT = oilify(plain, swatch_fit(1024, 1448, rot=True)) * 0.95
save(innerT, 'docenv_inner_paint.jpg'); save(np.repeat(relief_of(swatch_fit(1024, 1448, rot=True))[..., None], 3, -1), 'docenv_inner_brush.png')

# ---------------- document: its own white paper and ink, painted in
doc = np.asarray(Image.open(DOC).convert('RGB')).astype(np.float32) / 255
DH, DW = doc.shape[:2]
paperD = hexc('#FCFBF8')
dist = np.sqrt(((doc - np.median(doc[20:60, 20:60].reshape(-1, 3), 0)) ** 2).sum(-1))
cov0 = np.clip((dist - 0.03) / 0.55, 0, 1)
core = cov0 > 0.6
num = blur3(doc * core[..., None], 2.0); den = gaussian_filter(core.astype(np.float32), 2.0)[..., None]
ink_col = np.where(den > 1e-3, num / np.maximum(den, 1e-3), doc)
s_doc = tile_rows(DW, DH, 1.05)
base = paperD[None, None, :] * (1 + 0.35 * detail_of(s_doc)[..., None]) * 0.985
warp = np.stack([gaussian_filter(rng.standard_normal((DH, DW)).astype(np.float32), 3) for _ in range(2)]); warp /= warp.std() + 1e-6
Y, X = np.mgrid[0:DH, 0:DW].astype(np.float32)
im = map_coordinates(cov0, [Y + warp[0] * 0.5, X + warp[1] * 0.5], order=1)
im = np.clip((gaussian_filter(im, 0.9) - 0.06) / 0.85, 0, 1)
rel = relief_of(s_doc)
covd = np.clip(im * (0.86 + 0.14 * (1 - rel)) + gaussian_filter(im, 2.4) * 0.10, 0, 0.95)[..., None]
save(base * (1 - covd) + ink_col * covd, 'doc_front_paint.jpg', 94)
save(np.repeat(rel[..., None], 3, -1), 'doc_brush.png')
save(paperD[None, None, :] * (1 + 0.35 * detail_of(tile_rows(DW, DH, 1.05, flip=True))[..., None]) * 0.975, 'doc_back_paint.jpg')

geo = dict(W=W, H=H, flap=FLAP, tip=[W / 2, FB], seal=None, sealTex=None, sealAnchor=None,
           doc=dict(W=DW, H=DH), opening=MOUTH)
json.dump(geo, open(f'{A}/geometry.json', 'w'))
print('ok', W, H, DW, DH, 'label px', int(label.sum()))
