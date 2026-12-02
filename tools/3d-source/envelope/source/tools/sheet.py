import sys, glob
from PIL import Image
files = sorted(glob.glob(sys.argv[1] + '/[to]*.png'))
bg = tuple(int(sys.argv[3][i:i+2], 16) for i in (0, 2, 4)) if len(sys.argv) > 3 else (128, 128, 128)
ims = []
for f in files:
    im = Image.open(f).convert('RGBA'); b = Image.new('RGBA', im.size, bg + (255,)); b.alpha_composite(im); ims.append(b.convert('RGB'))
w = 520; h = int(ims[0].height * w / ims[0].width); cols = 3; rows = (len(ims) + cols - 1) // cols
S = Image.new('RGB', (w * cols, h * rows), (60, 60, 60))
for i, im in enumerate(ims): S.paste(im.resize((w, h), Image.LANCZOS), ((i % cols) * w, (i // cols) * h))
S.save(sys.argv[2])
