import asyncio, base64, sys, os
from playwright.async_api import async_playwright
OUT = sys.argv[1]; os.makedirs(OUT, exist_ok=True)
SHOTS = [(0.0, 0.0, 0.0, 1.0), (0.0, 0.75, 0.35, 0.9), (1.35, -0.6, 0.45, 0.95), (2.6, 0.9, 0.25, 1.0), (4.5, -0.7, -0.2, 0.55), (4.5, 2.6, 0.2, 0.9)]
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        pg = await b.new_page(viewport={'width': 1200, 'height': 760})
        await pg.goto('http://localhost:8766/index.html?ui=0'); await pg.wait_for_function('window.__ready === true', timeout=90000)
        for i, (t, yaw, pitch, zoom) in enumerate(SHOTS):
            d = await pg.evaluate('''([t,y,p,z]) => { const e = window.__env; const v = e.view; v.yaw=v.ty=y; v.pitch=v.tp=p; v.zoom=v.tz=z; e.seek(t); return e.renderer.domElement.toDataURL('image/png'); }''', [t, yaw, pitch, zoom])
            open(f'{OUT}/o{i}_{t:.2f}.png', 'wb').write(base64.b64decode(d.split(',')[1]))
        await b.close()
asyncio.run(main())
