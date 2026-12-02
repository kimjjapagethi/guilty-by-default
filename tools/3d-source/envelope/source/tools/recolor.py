"""Re-colour a painted texture to a brand colour while keeping its brushwork.
Each pixel keeps its value relative to the texture's median (strokes, ridges, fold lines,
painted light/dark), the hue/chroma becomes the target colour.
usage: recolor.py in.jpg out.jpg '#AB073D' [level=1.0] [keep_hue=0.15]"""
import sys, numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter
src, dst, hexc = sys.argv[1], sys.argv[2], sys.argv[3]
level = float(sys.argv[4]) if len(sys.argv) > 4 else 1.0
keep = float(sys.argv[5]) if len(sys.argv) > 5 else 0.15
im = Image.open(src); has_a = im.mode == 'RGBA'
a = np.asarray(im.convert('RGBA')).astype(np.float32) / 255
rgb, al = a[..., :3], a[..., 3]
tgt = np.array([int(hexc.lstrip('#')[i:i + 2], 16) for i in (0, 2, 4)], np.float32) / 255
# work in linear light so the value ratios behave like pigment
lin = lambda c: np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
srgb = lambda c: np.where(c <= 0.0031308, c * 12.92, 1.055 * np.power(np.clip(c, 0, None), 1 / 2.4) - 0.055)
L = lin(rgb); Y = L @ np.array([0.2126, 0.7152, 0.0722], np.float32)
mask = al > 0.5
med = np.median(Y[mask]) if mask.any() else np.median(Y)
ratio = Y / max(med, 1e-5)
T = lin(tgt) * level
out = T[None, None, :] * ratio[..., None]
# keep a little of the original pigment drift (warm/cool variation between strokes)
chroma = L / np.maximum(Y[..., None], 1e-5); cm = np.median(chroma[mask], 0)
out = out * (1 + keep * (chroma / cm - 1))
res = np.clip(srgb(out), 0, 1)
o = np.dstack([res, al]) if has_a else res
Image.fromarray((o * 255).astype(np.uint8), 'RGBA' if has_a else 'RGB').save(dst, **({'quality': 93} if dst.endswith('.jpg') else {'optimize': True}))
print(dst, 'median ->', (srgb(T) * 255).round(), 'mean out', (res.reshape(-1, 3).mean(0) * 255).round(1))
