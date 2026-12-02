"""Remove the scan's tri-fold creases (tone only, text untouched) and add one soft half-fold crease.
usage: refold_letter.py in.jpg out.jpg folds_csv [mirror]"""
import sys, numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter1d
src, dst, folds = sys.argv[1], sys.argv[2], [int(v) for v in sys.argv[3].split(',')]
a = np.asarray(Image.open(src).convert('RGB')).astype(np.float32) / 255
H, W = a.shape[:2]
L = a @ np.array([0.3, 0.59, 0.11], np.float32)
paper = L > np.percentile(L, 35)                      # ignore ink when measuring the paper tone of each row
prof = np.array([np.median(L[r][paper[r]]) if paper[r].sum() > 50 else np.nan for r in range(H)])
prof = np.where(np.isnan(prof), np.nanmedian(prof), prof)
base = gaussian_filter1d(prof, 30)
ratio = np.ones(H)
for f in folds:
    lo, hi = max(0, f - 16), min(H, f + 17)
    ratio[lo:hi] = prof[lo:hi] / base[lo:hi]
ratio = gaussian_filter1d(ratio, 1.0)
out = a / ratio[:, None, None]
# the new single fold across the middle: a faint valley line with a soft lit shoulder
y = np.arange(H) - H / 2
crease = 1 - 0.045 * np.exp(-(y / 2.2) ** 2) + 0.018 * np.exp(-((y - 6) / 5) ** 2)
out = out * crease[:, None, None]
Image.fromarray((np.clip(out, 0, 1) * 255).astype(np.uint8)).save(dst, quality=94)
print(dst, 'removed', folds, 'max correction', round(float(np.abs(ratio - 1).max()), 3))
