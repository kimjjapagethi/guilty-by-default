"""Use a supplied oil-paint swatch (e.g. burgundy_wall.png) as the envelope's paint surface.
The swatch provides colour, brush strokes and canvas grain; the envelope's construction lines
(fold edges, the bottom-flap paper edges) are re-stated on top from the original textures.
usage: apply_ref_texture.py swatch.png assets/"""
import sys, numpy as np, cv2
from PIL import Image
from scipy.ndimage import gaussian_filter
ref_p, A = sys.argv[1], sys.argv[2]
def blur3(a, s): return np.stack([gaussian_filter(a[..., c], s) for c in range(3)], -1)
lum = lambda a: a @ np.array([0.3, 0.59, 0.11], np.float32)
ref = np.asarray(Image.open(ref_p).convert('RGB')).astype(np.float32) / 255
ref = ref[40:-40, 40:-40]                                        # painted border
low = blur3(ref, 220); m = ref.reshape(-1, 3).mean(0)
ref = ref / np.maximum(low, 1e-3) * (m + (low - m) * 0.45)       # keep 45% of the swatch's broad tonal drift, drop the vignette

def fit(img, W, H, flip=(False, False), shift=(0.5, 0.5)):
    if flip[0]: img = img[:, ::-1]
    if flip[1]: img = img[::-1]
    h, w = img.shape[:2]; s = max(W / w, H / h) * 1.0001
    im = cv2.resize(img, (int(np.ceil(w * s)), int(np.ceil(h * s))), interpolation=cv2.INTER_CUBIC if s > 1 else cv2.INTER_AREA)
    y0 = int((im.shape[0] - H) * shift[1]); x0 = int((im.shape[1] - W) * shift[0])
    return im[y0:y0 + H, x0:x0 + W]

def relief(img):
    l = lum(img); hp = l - gaussian_filter(l, 6)
    hp = gaussian_filter(hp, 0.8); hp = (hp - np.percentile(hp, 1)) / (np.percentile(hp, 99) - np.percentile(hp, 1) + 1e-6)
    return np.clip(hp, 0, 1)

def lines_from(orig):
    o = cv2.bilateralFilter(orig.astype(np.float32), 9, 0.06, 7)
    hp = o - blur3(o, 3.5); lw = np.abs(lum(hp))
    w = np.clip((gaussian_filter(lw, 1.2) - 0.012) / 0.02, 0, 1)
    w = cv2.morphologyEx((w > 0.5).astype(np.uint8), cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3))).astype(np.float32) * w
    return blur3(hp, 0.9) * gaussian_filter(w, 1.0)[..., None]

def save(a, n, q=93):
    Image.fromarray(np.clip(a * 255, 0, 255).astype(np.uint8)).save(f'{A}/{n}', quality=q) if n.endswith('.jpg') else \
        Image.fromarray(np.clip(a * 255, 0, 255).astype(np.uint8)).save(f'{A}/{n}', optimize=True)

ONLY_LETTER = len(sys.argv) > 3 and sys.argv[3] == 'letter'
jobs = [] if ONLY_LETTER else [('envelope_flap.jpg', 'envelope_flap', (False, False), (0.5, 0.5), 1.0),
        ('envelope_pocket.jpg', 'envelope_pocket', (True, True), (0.2, 0.7), 1.0)]
for src, out, fl, sh, k in jobs:
    orig = np.asarray(Image.open(f'{A}/{src}').convert('RGB')).astype(np.float32) / 255
    H, W = orig.shape[:2]
    t = fit(ref, W, H, fl, sh) * k
    t = np.clip(t + lines_from(orig) * 1.25, 0, 1)
    save(t, out + '_paint.jpg'); r = relief(fit(ref, W, H, fl, sh)); save(np.repeat(r[..., None], 3, -1), out + '_brush.png')
    print(out, W, H, 'mean', (t.reshape(-1, 3).mean(0) * 255).round(1))
# inner side of the paper: same paint, quieter and a touch deeper
if not ONLY_LETTER:
  orig = np.asarray(Image.open(f'{A}/envelope_inner.jpg').convert('RGB')).astype(np.float32) / 255
  H, W = orig.shape[:2]
  t = fit(ref, W, H, (True, False), (0.6, 0.3)); t = blur3(t, 0.6) * 0.93
  save(t, 'envelope_inner_paint.jpg'); r = relief(fit(ref, W, H, (True, False), (0.6, 0.3))); save(np.repeat(r[..., None], 3, -1), 'envelope_inner_brush.png')
  print('inner done')

# ---------------------------------------------------------------- letter: same oil surface, original paper colour
def tile_to(img, W, H, scale):
    im = cv2.resize(img, (int(img.shape[1] * scale), int(img.shape[0] * scale)), interpolation=cv2.INTER_CUBIC if scale > 1 else cv2.INTER_AREA)
    reps = []; y = 0; k = 0
    while sum(r.shape[0] for r in reps) < H:
        reps.append(im if k % 2 == 0 else im[::-1]); k += 1
    col = np.concatenate(reps, 0)[:H]
    x0 = max(0, (col.shape[1] - W) // 2)
    return col[:, x0:x0 + W] if col.shape[1] >= W else cv2.resize(col, (W, H))
def letter_surface(scan_name, out_name, brush_name, ink=True, seed=21, flip=False):
    rng = np.random.default_rng(seed)
    src = np.asarray(Image.open(f'{A}/{scan_name}').convert('RGB')).astype(np.float32) / 255
    H, W = src.shape[:2]
    ll = lum(src); paper_l = gaussian_filter(ll, 18)
    inkm = np.clip((paper_l - ll - 0.035) / 0.30, 0, 1)
    hole = (gaussian_filter(inkm, 1.2) > 0.03).astype(np.uint8)
    small = cv2.resize((src * 255).astype(np.uint8), (W // 2, H // 2), interpolation=cv2.INTER_AREA)
    paper = cv2.inpaint(small, cv2.resize(hole, (W // 2, H // 2), interpolation=cv2.INTER_NEAREST), 5, cv2.INPAINT_TELEA)
    paper = cv2.resize(paper, (W, H), interpolation=cv2.INTER_CUBIC).astype(np.float32) / 255
    base = blur3(paper, 5)                                          # the letter's own ivory colour (scan ribbing removed)
    sw = tile_to(ref, W, H, 1.05)
    if flip: sw = sw[:, ::-1]
    L = lum(sw); detail = L / np.maximum(gaussian_filter(L, 40), 1e-3) - 1       # brush/impasto modulation only, no colour
    detail = np.clip(detail, -0.35, 0.35)
    out = base * (1 + 0.6 * detail[..., None])
    rel = relief(sw)
    if ink:
        warp = np.stack([gaussian_filter(rng.standard_normal((H, W)).astype(np.float32), 3) for _ in range(2)]); warp /= warp.std() + 1e-6
        yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
        from scipy.ndimage import map_coordinates
        im = map_coordinates(inkm, [yy + warp[0] * 0.55, xx + warp[1] * 0.55], order=1)
        im = np.clip((gaussian_filter(im, 1.05) - 0.10) / 0.80, 0, 1)
        bleed = gaussian_filter(im, 2.6) * 0.16
        load_ = 0.80 + 0.20 * (1 - rel)                                  # thinner ink on paint ridges
        cov = np.clip((im * load_ + bleed) * 0.82, 0, 0.86)[..., None]
        out = out * (1 - cov) + np.array([0.27, 0.20, 0.20], np.float32) * cov
    save(np.clip(out, 0, 1), out_name, 93)
    if brush_name: save(np.repeat(rel[..., None], 3, -1), brush_name)
    print(out_name, W, H)
if len(sys.argv) > 3 and 'letter' in sys.argv[3]:
    letter_surface('letter_front.jpg', 'letter_front_paint.jpg', 'letter_brush.png')
    letter_surface('letter_back.jpg', 'letter_back_paint.jpg', None, ink=False, flip=True)
