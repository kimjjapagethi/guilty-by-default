# Real browser compositing: the page background changes, the component canvas stays transparent.
import asyncio, sys, os
from playwright.async_api import async_playwright
from PIL import Image
OUT = 'work/bg'; os.makedirs(OUT, exist_ok=True)
BGS = {'white': '%23ffffff', 'black': '%230b0b0c', 'teal': '%231f4f5a', 'gradient': 'linear-gradient(135deg,%23f6d365,%23fda085 50%,%237b4397)'}
TIMES = [0.0, 0.8, 2.6, 3.4, 4.5]
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        for name, bg in BGS.items():
            pg = await b.new_page(viewport={'width': 960, 'height': 600})
            await pg.goto(f'http://localhost:8765/index.html?ui=0&bg={bg}')
            await pg.wait_for_function('window.__ready === true', timeout=90000)
            for t in TIMES:
                await pg.evaluate('(t) => window.__env.seek(t)', t)
                await pg.wait_for_timeout(150)
                await pg.screenshot(path=f'{OUT}/{name}_{t:.1f}.png')
            await pg.close()
        await b.close()
asyncio.run(main())
names = list(BGS); w, h = 384, 240
S = Image.new('RGB', (w * len(TIMES), h * len(names)), (40, 40, 40))
for r, n in enumerate(names):
    for c, t in enumerate(TIMES):
        S.paste(Image.open(f'{OUT}/{n}_{t:.1f}.png').convert('RGB').resize((w, h), Image.LANCZOS), (c * w, r * h))
S.save('work/bg_grid.png')
