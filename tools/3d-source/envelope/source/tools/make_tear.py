"""Torn-paper mark left on the envelope body where the wax seal pulled away (RGBA, seal-crop space)."""
import sys, json, math, numpy as np, cv2
from PIL import Image
from scipy.ndimage import gaussian_filter
A = sys.argv[1]; g = json.load(open(f'{A}/geometry.json')); st = g['sealTex']; S = st['size']
r = np.random.default_rng(5)
yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
cx, cy = st['cx'], st['cy']; rad = np.array(g['seal']['r']); N = len(rad)
th = np.mod(np.arctan2(yy - cy, xx - cx), 2 * np.pi)
R = np.interp(th, np.linspace(0, 2 * np.pi, N, endpoint=False), rad, period=2 * np.pi)
rn = np.hypot(xx - cx, yy - cy) / R
# body area that the wax touched = seal footprint minus the flap (crop px -> envelope px)
flap = np.zeros((S, S), np.uint8)
poly = (np.array(g['flap']) - np.array([st['x0'], st['y0']])) * 8
cv2.fillPoly(flap, [np.round(poly).astype(np.int32)], 1, lineType=cv2.LINE_AA, shift=3)
foot = (rn < 0.97).astype(np.float32) * (1 - gaussian_filter(flap.astype(np.float32), 1.5))
def noise(s, seed):
    n = gaussian_filter(np.random.default_rng(seed).standard_normal((S, S)).astype(np.float32), s); return n / n.std()
# ragged torn patches: the dyed top layer came off with the wax in irregular islands
torn = (noise(14, 1) * 0.7 + noise(4, 2) * 0.28 + (0.95 - rn) * 2.6) > 0.15
torn = torn & (foot > 0.5)
torn = cv2.morphologyEx(torn.astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8)).astype(np.float32)
tornS = gaussian_filter(torn, 0.9)
fib = 0.5 + 0.5 * np.tanh(noise(2.2, 3) * 0.9 + noise(1.0, 4) * 0.35)                       # raw paper fibres
pale = np.array([0.88, 0.50, 0.58], np.float32); deep = np.array([0.66, 0.16, 0.32], np.float32)
col = pale[None, None] * fib[..., None] + deep[None, None] * (1 - fib[..., None])
edge = np.clip(gaussian_filter(torn, 1.6) - gaussian_filter(torn, 0.6), 0, 1)                # lifted rim shadow
rim_dark = np.clip(np.abs(gaussian_filter(torn, 2.0) - torn) * 2.2, 0, 1) * (1 - torn)
residue = ((noise(2.5, 7) > 2.6) & (foot > 0.5)).astype(np.float32)                          # wax crumbs left behind
residue = gaussian_filter(residue, 0.7)
rgb = col * tornS[..., None]
rgb = rgb * (1 - 0.35 * edge[..., None])
rgb = rgb + np.array([0.30, 0.02, 0.10]) * rim_dark[..., None] * (1 - tornS[..., None])
wax = np.array([0.26, 0.08, 0.11], np.float32)
alpha = np.clip(tornS * 0.95 + rim_dark * 0.55 + residue * 0.9, 0, 1) * np.clip(foot * 1.2, 0, 1)
rgb = rgb * (1 - residue[..., None]) + wax * residue[..., None]
rgb = np.where(alpha[..., None] > 1e-3, rgb / np.maximum(tornS[..., None] + rim_dark[..., None] * 0.55 + residue[..., None], 1e-3) * np.maximum(tornS[..., None], 0.0) + (1 - tornS[..., None]) * np.where(residue[..., None] > 0.2, wax, np.array([0.35, 0.08, 0.12])), 0)
out = np.dstack([np.clip(rgb, 0, 1), alpha])
Image.fromarray((out * 255).astype(np.uint8), 'RGBA').save(f'{A}/wax_tear.png', optimize=True)
print('tear coverage', float((alpha > 0.1).mean()))
