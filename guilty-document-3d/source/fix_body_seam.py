"""Remove the faint horizontal seam in the envelope body texture at the closed flap's edge (where the hidden
part under the flap was filled in): even out the row brightness across a band and cross-fade the mirrored
fill into a shifted copy so the brush strokes don't flip direction at one line.
usage: fix_body_seam.py original_body.jpg out_body.jpg FB"""
import sys, numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter1d
src, dst, FB = sys.argv[1], sys.argv[2], float(sys.argv[3])
a = np.asarray(Image.open(src).convert('RGB')).astype(np.float32)
H, W, _ = a.shape
y = np.arange(H)
# 1) replace the mirrored strip around the seam with a vertically shifted copy (same stroke direction),
#    cross-faded over a wide band so there is no single line
off = 260
shifted = a[np.clip(y + off, 0, H - 1)]
w = np.clip(1 - np.abs(y - (FB + 8)) / 46.0, 0, 1) ** 1.2          # 1 at the seam, 0 at +-46 px
w = w[:, None, None]
b = a * (1 - w) + shifted * w
# 2) flatten the row brightness profile across the band (a 2-4 level dip reads as a line once lit)
rows = b.mean(axis=(1, 2))
smooth = gaussian_filter1d(rows, 40)
k = np.ones(H, np.float32)
band = (y > FB - 70) & (y < FB + 90)
k[band] = (smooth / np.maximum(rows, 1e-3))[band]
k = gaussian_filter1d(k, 2)
b = b * k[:, None, None]
Image.fromarray(np.clip(b, 0, 255).astype(np.uint8)).save(dst, quality=93, subsampling=0)
r0 = a.mean(axis=(1, 2)); r1 = b.mean(axis=(1, 2))
print('row brightness range in band before %.1f-%.1f, after %.1f-%.1f' % (r0[band].min(), r0[band].max(), r1[band].min(), r1[band].max()))
