"""Offline render: deterministic RGBA PNG frames from the real component (headless Chrome).
usage: python3 tools/render_frames.py OUTDIR [fps] [width] [height] [url]"""
import asyncio, base64, sys, os
from playwright.async_api import async_playwright
OUT = sys.argv[1]; FPS = int(sys.argv[2]) if len(sys.argv) > 2 else 30
W = int(sys.argv[3]) if len(sys.argv) > 3 else 1920; H = int(sys.argv[4]) if len(sys.argv) > 4 else 1080
URL = sys.argv[5] if len(sys.argv) > 5 else 'http://localhost:8765/index.html?ui=0'
os.makedirs(OUT, exist_ok=True)
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        pg = await b.new_page(viewport={'width': 800, 'height': 500})
        await pg.goto(URL); await pg.wait_for_function('window.__ready === true', timeout=90000)
        await pg.evaluate('''([fps,w,h]) => { window.__it = window.__env.frames({ fps, width: w, height: h }); }''', [FPS, W, H])
        i = 0
        while True:
            r = await pg.evaluate('''async () => { const n = await window.__it.next(); if (n.done) return null; return n.value.canvas.toDataURL('image/png'); }''')
            if r is None: break
            open(f'{OUT}/frame_{i:04d}.png', 'wb').write(base64.b64decode(r.split(',')[1])); i += 1
        print('frames', i)
        await b.close()
asyncio.run(main())
