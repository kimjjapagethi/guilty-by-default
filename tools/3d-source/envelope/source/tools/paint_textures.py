"""
Painterly texture pass (UV space).
Re-paints the existing albedo textures with real brush strokes (Hertzmann-style layered stroke
painting: strokes follow the form / a guide direction, sizes refine where detail is needed),
and writes a matching brush-relief map for every texture so the shader can make light and
shadow edges break along the *same* strokes. Everything lives in UV space -> strokes stay glued
to the surfaces while they move.

usage: python3 tools/paint_textures.py public/assets
"""
import sys, json, math
import numpy as np, cv2
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates

A = sys.argv[1]
rng = np.random.default_rng(11)

def load(n):
    return np.asarray(Image.open(f'{A}/{n}').convert('RGB')).astype(np.float32) / 255.0
def save(a, n, q=92):
    im = Image.fromarray(np.clip(a * 255, 0, 255).astype(np.uint8))
    im.save(f'{A}/{n}', quality=q) if n.endswith('.jpg') else im.save(f'{A}/{n}', optimize=True)

def blur3(img, s):
    return np.stack([gaussian_filter(img[..., c], s) for c in range(3)], -1) if s > 0 else img

def lum(img):
    return img @ np.array([0.3, 0.59, 0.11], np.float32)

def pigment_field(shape, scale, seed):
    """low-frequency hue/value drift, like thinly layered paint"""
    r = np.random.default_rng(seed)
    f = np.zeros(shape + (3,), np.float32)
    for s, w in ((scale, 1.0), (scale / 2.5, 0.5), (scale / 6, 0.25)):
        n = r.standard_normal((shape[0], shape[1], 3)).astype(np.float32)
        n = blur3(n, s); n /= (n.std() + 1e-6)
        f += n * w
    return f / 1.4

def paint(src, radii, guide_angle=None, thresh=0.035, seed=1, max_len=10, jitter=0.035,
          bristles=4, alpha=0.9, height_out=True, bvar=0.03, fine_thresh=None, cover=1):
    """Layered stroke painting. src float RGB 0..1. guide_angle: HxW radians used where the
    image itself has no structure (flat colour fields)."""
    r = np.random.default_rng(seed)
    H, W = src.shape[:2]
    canvas = blur3(src, radii[0] * 1.2).copy()
    height = np.zeros((H, W), np.float32)
    for R in radii:
        ref = blur3(src, max(R * 0.45, 0.6))
        L = lum(ref)
        gx = cv2.Sobel(L, cv2.CV_32F, 1, 0, ksize=3); gy = cv2.Sobel(L, cv2.CV_32F, 0, 1, ksize=3)
        gmag = np.hypot(gx, gy)
        err = np.abs(canvas - ref).sum(-1)
        step = max(1, int(R * 0.9))
        pts = []
        for y in range(0, H, step):
            for x in range(0, W, step):
                cell = err[y:y + step, x:x + step]
                # always cover on the coarsest layer, otherwise only where the painting is still wrong
                th_ = fine_thresh if (fine_thresh is not None and R == radii[-1] and len(radii) > 1) else thresh
                if R in radii[:cover] or cell.mean() > th_:
                    iy, ix = np.unravel_index(np.argmax(cell), cell.shape)
                    pts.append((x + ix, y + iy))
        r.shuffle(pts)
        for (x0, y0) in pts:
            c = ref[y0, x0].copy()
            c = c * (1 + r.normal(0, jitter)) + r.normal(0, jitter * 0.35, 3)   # pigment variation per stroke
            path = [(x0, y0)]; sdev = r.normal(0, 0.22)
            x, y = float(x0), float(y0); pdx = pdy = 0.0
            for i in range(max_len):
                xi, yi = int(min(max(x, 0), W - 1)), int(min(max(y, 0), H - 1))
                if gmag[yi, xi] > 0.02:
                    dx, dy = -gy[yi, xi], gx[yi, xi]              # along the edge (normal to gradient)
                elif guide_angle is not None:
                    a = guide_angle[yi, xi] + sdev; dx, dy = math.cos(a), math.sin(a)
                else:
                    break
                n = math.hypot(dx, dy) + 1e-9; dx /= n; dy /= n
                if dx * pdx + dy * pdy < 0: dx, dy = -dx, -dy        # keep curving the same way
                x += dx * R; y += dy * R; pdx, pdy = dx, dy
                xi, yi = int(x), int(y)
                if not (0 <= xi < W and 0 <= yi < H): break
                if i >= 2 and np.abs(ref[yi, xi] - c).sum() > np.abs(ref[yi, xi] - canvas[yi, xi]).sum(): break
                path.append((x, y))
            if len(path) < 2:
                path.append((x0 + r.normal(0, 0.5) * R, y0 + r.normal(0, 0.5) * R))
            P = np.array(path, np.float32)
            # one loaded brush stroke: a body of colour with soft edges, then bristle grooves
            # running along it (lighter/darker paint ridges), and a matching relief
            th = max(2, int(round(R * 1.15)))
            x_min, y_min = max(int(P[:, 0].min() - th - 3), 0), max(int(P[:, 1].min() - th - 3), 0)
            x_max, y_max = min(int(P[:, 0].max() + th + 4), W), min(int(P[:, 1].max() + th + 4), H)
            if x_max <= x_min or y_max <= y_min: continue
            Ps = (np.round((P - np.array([x_min, y_min])) * 4)).astype(np.int32).reshape(-1, 1, 2)
            body = np.zeros((y_max - y_min, x_max - x_min), np.uint8)
            cv2.polylines(body, [Ps], False, 255, th, cv2.LINE_AA, shift=2)
            body = cv2.GaussianBlur(body, (0, 0), max(0.7, R * 0.08)).astype(np.float32) / 255.0
            seg = P[-1] - P[0]; nrm = np.array([-seg[1], seg[0]]); nrm /= (np.linalg.norm(nrm) + 1e-6)
            groove = np.zeros_like(body)
            nb = int(r.integers(max(2, bristles - 3), bristles + 4))
            # resample the path densely so bristles can start/stop partway (dry-brush breaks)
            tt = np.linspace(0, 1, 24); cum = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
            Pd = np.stack([np.interp(tt * cum[-1], cum, P[:, 0]), np.interp(tt * cum[-1], cum, P[:, 1])], 1)
            for b_ in range(nb):
                off = r.uniform(-0.48, 0.48) * th
                t0 = int(r.integers(0, 6)) if r.random() < 0.5 else 0
                t1 = 24 - (int(r.integers(0, 8)) if r.random() < 0.6 else 0)
                if t1 - t0 < 3: continue
                wob = r.normal(0, 0.35, (t1 - t0, 1)).cumsum(0) * 0.25
                Q = (np.round((Pd[t0:t1] + nrm * (off + wob) - np.array([x_min, y_min])) * 4)).astype(np.int32).reshape(-1, 1, 2)
                gm = np.zeros_like(body, dtype=np.uint8)
                cv2.polylines(gm, [Q], False, 255, int(r.integers(1, max(2, th // 7) + 1)), cv2.LINE_AA, shift=2)
                groove += gm.astype(np.float32) / 255.0 * r.uniform(-1, 1)
            groove = np.clip(groove, -1, 1) * body
            sub = canvas[y_min:y_max, x_min:x_max]
            a_ = body * alpha
            col = c[None, None, :] * (1 + bvar * groove[..., None])
            sub += (np.clip(col, 0, 1) - sub) * a_[..., None]
            if height_out:
                hs = height[y_min:y_max, x_min:x_max]
                load = 0.55 + 0.45 * r.random()
                prof = load * (0.7 + 0.3 * body) + 0.22 * groove
                hs += (prof - hs) * a_ * 0.95
        print('  layer R=%d strokes=%d' % (R, len(pts)), flush=True)
    return np.clip(canvas, 0, 1), height

def relief_to_png(h, name, blur=1.6):
    h = gaussian_filter(h, blur)
    h = (h - h.min()) / (h.max() - h.min() + 1e-6)
    save(np.repeat(h[..., None], 3, -1), name)

geo = json.load(open(f'{A}/geometry.json'))
JOBS = sys.argv[2].split(',') if len(sys.argv) > 2 else ['flap', 'pocket', 'inner', 'letter', 'back', 'wax']

# --------------------------------------------------------------- envelope (flap + pocket + inner)
def envelope_guides(H, W):
    """brush directions that follow the construction of the envelope: strokes run along the
    nearest fold/edge, like a painter modelling flat planes"""
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    tip = geo['tip']
    aL = math.atan2(tip[1] - 107, tip[0] - 0)          # left flap edge direction
    aR = math.atan2(tip[1] - 107, tip[0] - W)
    bL = math.atan2(842 - (H - 4), 710 - 0)            # bottom flap edges
    bR = math.atan2(842 - (H - 4), 1855 - W)
    ang = np.where(xx < W / 2, aL, aR).astype(np.float32)
    below = yy > (H - 4) + (842 - (H - 4)) * np.where(xx < W / 2, xx / 710, (W - xx) / (W - 1855))
    ang = np.where(below & (yy > 900), np.where(xx < W / 2, bL, bR), ang)
    n = gaussian_filter(rng.standard_normal((H, W)).astype(np.float32), 40); n /= n.std()
    return ang + 0.18 * n

def painterly_envelope(name, seed, desat=0.12, radii=(48, 26)):
    src = load(name)
    H, W = src.shape[:2]
    # restrained saturation, heavier tone, pigment drift (warm/cool burgundy patches)
    L = lum(src)[..., None]
    src = L + (src - L) * (1 - desat)
    pf = pigment_field((H, W), 170, seed)
    src = src * (1 + 0.04 * pf[..., :1]) + np.stack([0.012 * pf[..., 1], -0.004 * pf[..., 2], 0.014 * pf[..., 2]], -1)
    orig = src.copy()
    src = src * 0.97
    # remove photographic fibre noise before painting (the brush provides the surface now)
    src = cv2.bilateralFilter(src.astype(np.float32), 9, 0.06, 7)
    out, h = paint(src, radii, envelope_guides(H, W), thresh=0.06, seed=seed, max_len=5, jitter=0.034,
                   bristles=8, alpha=0.85, bvar=0.05, cover=2)
    # structural lines (folds, paper edges) are re-stated with a small brush, like a painter's drawing:
    # take the line detail of the source and lay it back where it is a real line (not fibre noise)
    hp = orig - blur3(orig, 3.5)
    lw = np.abs(lum(hp))
    w = np.clip((gaussian_filter(lw, 1.2) - 0.012) / 0.02, 0, 1)
    w = cv2.morphologyEx((w > 0.5).astype(np.uint8), cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3))).astype(np.float32) * w
    w = gaussian_filter(w, 1.0)[..., None]
    out = np.clip(out + blur3(hp, 0.8) * w * 1.15, 0, 1)
    return out, h

if 'flap' in JOBS:
  print('envelope_flap'); f, hf = painterly_envelope('envelope_flap.jpg', 3)
  save(f, 'envelope_flap_paint.jpg'); relief_to_png(hf, 'envelope_flap_brush.png')
if 'pocket' in JOBS:
  print('envelope_pocket'); p, hp = painterly_envelope('envelope_pocket.jpg', 4)
  save(p, 'envelope_pocket_paint.jpg'); relief_to_png(hp, 'envelope_pocket_brush.png')
if 'inner' in JOBS:
  print('envelope_inner')
  src = load('envelope_inner.jpg'); Hh, Ww = src.shape[:2]
  L = lum(src)[..., None]; src = (L + (src - L) * 0.85) * 0.95
  src = cv2.bilateralFilter(src.astype(np.float32), 9, 0.06, 7)
  gi = np.full((Hh, Ww), 0.55, np.float32) + gaussian_filter(rng.standard_normal((Hh, Ww)).astype(np.float32), 30) * 8
  i, hi = paint(src, (44, 24), gi, thresh=0.06, seed=5, max_len=6, jitter=0.03, bristles=8, alpha=0.85, bvar=0.05, cover=2)
  save(i, 'envelope_inner_paint.jpg'); relief_to_png(hi, 'envelope_inner_brush.png')

# --------------------------------------------------------------- letter: painted paper + ink that sits in the paint
def painterly_letter(name, seed, ink=True):
    src = load(name)
    H, W = src.shape[:2]
    ll = lum(src)
    paper_l = gaussian_filter(ll, 18)
    inkm = np.clip((paper_l - ll - 0.035) / 0.30, 0, 1)                       # text & logo coverage
    # paper only (ink removed) -> painted with broad, horizontal-ish strokes
    hole = (gaussian_filter(inkm, 1.2) > 0.03).astype(np.uint8)
    small = cv2.resize((src * 255).astype(np.uint8), (W // 2, H // 2), interpolation=cv2.INTER_AREA)
    paper = cv2.inpaint(small, cv2.resize(hole, (W // 2, H // 2), interpolation=cv2.INTER_NEAREST), 5, cv2.INPAINT_TELEA)
    paper = cv2.resize(paper, (W, H), interpolation=cv2.INTER_CUBIC).astype(np.float32) / 255
    pf = pigment_field((H, W), 120, seed)
    paper = paper * (1 + 0.03 * pf[..., :1]) + np.stack([0.006 * pf[..., 1], 0.002 * pf[..., 0], -0.008 * pf[..., 2]], -1)
    paper = cv2.bilateralFilter(paper.astype(np.float32), 9, 0.05, 7)
    guide = np.full((H, W), 0.0, np.float32) + gaussian_filter(rng.standard_normal((H, W)).astype(np.float32), 50) * 6
    painted, h = paint(paper, (40, 22), guide, thresh=0.05, seed=seed, max_len=6, jitter=0.024, cover=2,
                       bristles=7, alpha=0.82, bvar=0.06)
    if ink:
        # ink is painted *into* the surface: slightly wobbling edges, uneven pigment load,
        # thinner on brush ridges, a soft bleed halo - layout and hierarchy unchanged
        warp = np.stack([gaussian_filter(rng.standard_normal((H, W)).astype(np.float32), 3) for _ in range(2)])
        warp /= warp.std() + 1e-6
        yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
        im = map_coordinates(inkm, [yy + warp[0] * 0.55, xx + warp[1] * 0.55], order=1)
        im = gaussian_filter(im, 1.05)
        im = np.clip((im - 0.10) / 0.80, 0, 1)
        bleed = gaussian_filter(im, 2.6) * 0.16
        hn = gaussian_filter(h, 1.0); hn = (hn - hn.min()) / (np.ptp(hn) + 1e-6)
        load_ = 0.78 + 0.22 * (1 - hn) + 0.06 * gaussian_filter(rng.standard_normal((H, W)).astype(np.float32), 1.5)
        dry = 0.86 + 0.14 * np.clip(gaussian_filter(rng.standard_normal((H, W)).astype(np.float32), 2.0) * 3 + 0.5, 0, 1)
        cov = np.clip((im * load_ * dry + bleed) * 0.80, 0, 0.84)[..., None]
        ink_col = np.array([0.27, 0.20, 0.20], np.float32) + 0.03 * pf[..., :3] * np.array([1, 0.6, 0.6])
        painted = painted * (1 - cov) + ink_col * cov
    return np.clip(painted, 0, 1), h

if 'letter' in JOBS:
  print('letter_front'); lf, hlf = painterly_letter('letter_front.jpg', 21)
  save(lf, 'letter_front_paint.jpg', 93); relief_to_png(hlf, 'letter_brush.png')
if 'back' in JOBS:
  print('letter_back'); lb, _ = painterly_letter('letter_back.jpg', 22, ink=False)
  save(lb, 'letter_back_paint.jpg')

# --------------------------------------------------------------- wax: weighty, sculpted, matte; strokes follow the round form
if 'wax' in JOBS:
  print('wax')
  wax = load('wax_albedo.png'); S = wax.shape[0]
  st = geo['sealTex']; cx, cy = st['cx'], st['cy']
  yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
  ang = np.arctan2(yy - cy, xx - cx) + math.pi / 2                           # circular strokes around the seal
  L = lum(wax)[..., None]; wax2 = L + (wax - L) * 0.85
  Lw = lum(wax2); m_ = np.median(Lw)
  wax2 = wax2 * (1 - np.clip((Lw - m_ - 0.04) / 0.25, 0, 0.75))[..., None] + np.median(wax2.reshape(-1, 3), 0) * np.clip((Lw - m_ - 0.04) / 0.25, 0, 0.75)[..., None]
  wax2 = cv2.bilateralFilter(wax2.astype(np.float32), 7, 0.08, 5)
  w, hw = paint(wax2, (14, 7, 3), ang, thresh=0.045, seed=31, max_len=4, jitter=0.03, bristles=5, alpha=0.85, bvar=0.06, cover=2)
  save(w, 'wax_paint.png'); relief_to_png(hw, 'wax_brush.png', 0.6)
print('done')
