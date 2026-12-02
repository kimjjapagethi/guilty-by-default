import asyncio, base64, os
from playwright.async_api import async_playwright
OUT = 'work/press'; os.makedirs(OUT, exist_ok=True)
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        pg = await b.new_page(viewport={'width': 1200, 'height': 760})
        errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto('http://localhost:8770/index.html?ui=0'); await pg.wait_for_function('window.__ready === true', timeout=120000)
        await pg.evaluate("() => { window.__desk.o.focusDur = 0.05; }")
        await pg.evaluate("() => window.__desk.open('document')")
        await pg.wait_for_function("window.__desk.items.document.state === 'playing'", timeout=90000)
        await pg.evaluate("() => { const d = window.__desk, e = d.items.document; e.seek(4.4); e._setState('done'); d._camSnap = true; d._stepCamDist(); d._camSnap = false; }")
        shot = lambda: pg.evaluate("() => { const d = window.__desk; d.items.document._stepCurl(); d._render(); return d.renderer.domElement.toDataURL('image/png'); }")
        save = lambda d, n: open(f'{OUT}/{n}.png', 'wb').write(base64.b64decode(d.split(',')[1]))
        save(await shot(), '0_still')
        # press the middle-left of the sheet; freeze the flutter clock at chosen ages for the screenshots
        await pg.mouse.move(520, 380); await pg.mouse.down(); await pg.mouse.up()
        print('flapping:', await pg.evaluate('!!window.__desk.items.document.flapHit'), '| still on document:', await pg.evaluate('window.__desk.active'))
        for age in (0.12, 0.3, 0.55, 2.6):
            await pg.evaluate(f"() => {{ const e = window.__desk.items.document; if (!e.flapHit) e.flapHit = {{ x: -0.5, y: 0.1, t0: 0, s: 1 }}; e.flapHit.t0 = performance.now()/1000 - {age}; }}")
            save(await shot(), f'1_age_{age}')
        print('after settle:', await pg.evaluate('window.__desk.items.document.flapHit'))
        print('errors:', errs)
        await b.close()
asyncio.run(main())
