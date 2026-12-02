# side-by-side: reference photo vs render of the sealed state (aligned by alpha bbox)
import sys, numpy as np
from PIL import Image
ref = Image.open('/mnt/user-data/uploads/16e9755a-image.jpg').convert('RGB').crop((0, 3, 2576, 1725))
r = Image.open(sys.argv[1]).convert('RGBA')
a = np.asarray(r)[..., 3]; ys, xs = np.nonzero(a > 128)
x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
print('render bbox', x0, x1, y0, y1, 'aspect', (x1 - x0) / (y1 - y0), 'ref aspect', 2576 / 1722)
env = r.crop((x0, y0, x1, y1))
bg = Image.new('RGBA', env.size, (128, 128, 128, 255)); bg.alpha_composite(env); env = bg.convert('RGB')
refs = ref.resize(env.size, Image.LANCZOS)
A = np.asarray(env).astype(float); B = np.asarray(refs).astype(float)
for name, (yy, xx) in {'flap': (0.25, 0.5), 'pocketL': (0.75, 0.15), 'bottom': (0.92, 0.5), 'seal': (0.69, 0.5)}.items():
    h, w = A.shape[:2]; sl = (slice(int(yy*h)-8, int(yy*h)+8), slice(int(xx*w)-8, int(xx*w)+8))
    print(name, 'render', A[sl].reshape(-1, 3).mean(0).round(1), 'ref', B[sl].reshape(-1, 3).mean(0).round(1))
mode = sys.argv[3] if len(sys.argv) > 3 else 'full'
if mode == 'seal':
    w, h = env.size; box = (int(w*0.40), int(h*0.52), int(w*0.60), int(h*0.86))
    env, refs = env.crop(box).resize((500, 500*(box[3]-box[1])//(box[2]-box[0]))), refs.crop(box).resize((500, 500*(box[3]-box[1])//(box[2]-box[0])))
elif mode == 'tl':
    w, h = env.size; box = (0, 0, int(w*0.3), int(h*0.3)); env, refs = env.crop(box).resize((500, 500)), refs.crop(box).resize((500, 500))
elif mode == 'edge':
    w, h = env.size; box = (int(w*0.2), int(h*0.3), int(w*0.4), int(h*0.6)); env, refs = env.crop(box).resize((500, 750)), refs.crop(box).resize((500, 750))
S = Image.new('RGB', (env.width * 2 + 10, env.height), (255, 255, 255)); S.paste(refs, (0, 0)); S.paste(env, (env.width + 10, 0)); S.save(sys.argv[2])
