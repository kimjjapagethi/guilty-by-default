import asyncio, base64, sys, json, os
from playwright.async_api import async_playwright
URL = 'http://localhost:8766/index.html?ui=0'
OUT = sys.argv[1] if len(sys.argv) > 1 else 'work/cap'
TIMES = [float(x) for x in (sys.argv[2].split(',') if len(sys.argv) > 2 else '0,0.6,1.4,2.5,3.2,4.5'.split(','))]
W, H = (int(sys.argv[3]), int(sys.argv[4])) if len(sys.argv) > 4 else (1600, 1000)
os.makedirs(OUT, exist_ok=True)
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'])
        pg = await b.new_page(viewport={'width': W, 'height': H}, device_scale_factor=1)
        logs = []
        pg.on('console', lambda m: logs.append(m.type + ': ' + m.text))
        pg.on('pageerror', lambda e: logs.append('PAGEERROR: ' + str(e)))
        await pg.goto(URL)
        try:
            await pg.wait_for_function('window.__ready === true', timeout=90000)
        except Exception as e:
            print('\n'.join(logs)); raise
        for t in TIMES:
            data = await pg.evaluate('''(t) => { window.__env.seek(t); return window.__env.renderer.domElement.toDataURL('image/png'); }''', t)
            open(f'{OUT}/t{t:.2f}.png', 'wb').write(base64.b64decode(data.split(',')[1]))
        print('\n'.join(l for l in logs if 'GPU stall' not in l)[:3000])
        await b.close()
asyncio.run(main())
