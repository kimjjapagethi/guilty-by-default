"""Re-generate the website hero (public/img/hero.jpg) from the game's cover image.
Run after the game cover changes:   python3 tools/sync-cover.py
The cover file is read from the `im.src = "media/common/....webp"` line in public/play/game.js,
so the site always follows whatever the game title screen really uses."""
import re, os, sys
from PIL import Image
root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public')
js = open(os.path.join(root, 'play', 'game.js'), encoding='utf8').read()
m = re.search(r'im\.src\s*=\s*"(media/common/[^"]+\.(?:webp|png|jpg))"', js)
if not m: sys.exit('cover path not found in game.js')
src = os.path.join(root, 'play', m.group(1))
im = Image.open(src).convert('RGB')
if im.width > 2560: im = im.resize((2560, round(im.height * 2560 / im.width)), Image.LANCZOS)
out = os.path.join(root, 'img', 'hero.jpg')
im.save(out, quality=88, optimize=True)
print('cover:', m.group(1), '->', out, im.size)
