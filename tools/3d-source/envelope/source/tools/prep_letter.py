"""Prepare a (new) letter scan: crop the scanner edge, detect the two fold creases, write
letter_front.jpg / letter_back.jpg and update geometry.json. usage: prep_letter.py scan.jpg assets/"""
import sys, json, numpy as np, cv2
from PIL import Image
from scipy.ndimage import gaussian_filter, gaussian_filter1d
src, A = sys.argv[1], sys.argv[2]
let = np.asarray(Image.open(src).convert('RGB')).astype(np.float32)
L = let.mean(2)
rows = L[:, 100:-100].mean(1)
top = 0
while top < 20 and rows[top] < rows[40] - 6 or rows[top] > 245: top += 1
bot = len(rows)
while bot > len(rows) - 20 and (rows[bot - 1] < rows[-40] - 6 or rows[bot - 1] > 245): bot -= 1
let = let[top:bot]; LH, LW = let.shape[:2]
m = np.concatenate([let[:, 20:80].mean(2), let[:, LW - 80:LW - 20].mean(2)], 1).mean(1)
hp = m - gaussian_filter1d(m, 25)
def crease(lo, hi):
    seg = hp[int(lo * LH):int(hi * LH)]; return int(lo * LH + np.argmin(gaussian_filter1d(seg, 2)))
folds = [crease(0.22, 0.45), crease(0.55, 0.80)]
Image.fromarray(np.clip(let, 0, 255).astype(np.uint8)).save(f'{A}/letter_front.jpg', quality=95, subsampling=0)
ll = let @ np.array([0.3, 0.59, 0.11], np.float32)
ink = (ll < gaussian_filter(ll, 15) - 12).astype(np.uint8); ink = cv2.dilate(ink, np.ones((7, 7), np.uint8))
half = cv2.resize(let.astype(np.uint8), (LW // 2, LH // 2), interpolation=cv2.INTER_AREA)
inp = cv2.inpaint(half, cv2.resize(ink, (LW // 2, LH // 2), interpolation=cv2.INTER_NEAREST), 6, cv2.INPAINT_TELEA)
back = cv2.resize(inp, (LW, LH), interpolation=cv2.INTER_CUBIC).astype(np.float32)[:, ::-1]
Image.fromarray(np.clip(back, 0, 255).astype(np.uint8)).save(f'{A}/letter_back.jpg', quality=90)
g = json.load(open(f'{A}/geometry.json')); g['letter'] = dict(W=LW, H=LH, folds=folds); json.dump(g, open(f'{A}/geometry.json', 'w'))
print('crop', top, bot, 'size', LW, LH, 'folds', folds, 'panels', folds[0], folds[1] - folds[0], LH - folds[1])
