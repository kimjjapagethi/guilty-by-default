import asyncio, base64, os
from playwright.async_api import async_playwright
OUT = 'work/focus'; os.makedirs(OUT, exist_ok=True)
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        pg = await b.new_page(viewport={'width': 1280, 'height': 800})
        errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto('http://localhost:8770/index.html?ui=0'); await pg.wait_for_function('window.__ready === true', timeout=120000)
        settle = "() => { const d = window.__desk; d._camSnap = true; d._stepCamDist(); d._camSnap = false; d._applyCamera(); d._syncButton(); }"
        shot = lambda: pg.evaluate("() => { const d = window.__desk; d._render(); return d.renderer.domElement.toDataURL('image/png'); }")
        async def save(n):
            d = await shot(); open(f'{OUT}/{n}.png', 'wb').write(base64.b64decode(d.split(',')[1]))
            await pg.screenshot(path=f'{OUT}/{n}_page.png')     # real page, incl. the HTML button
        btn = lambda: pg.evaluate("() => { const b = window.__desk.btn, r = b.getBoundingClientRect(); return { text: b.textContent, op: b.style.opacity, x: r.x + r.width/2, y: r.y + r.height/2 }; }")
        await pg.evaluate("() => { window.__desk.o.focusDur = 0.05; }")
        print('button on desk:', await btn())
        for name, end in (('letter', 4.5), ('document', 4.4)):
            await pg.evaluate(f"() => window.__desk.open('{name}')")
            await pg.wait_for_function(f"window.__desk.items.{name}.state === 'playing'", timeout=90000)
            print(name, 'button while playing:', (await btn())['op'])
            await pg.evaluate(f"() => {{ const e = window.__desk.items.{name}; e.seek({end}); e._setState('done'); }}"); await pg.evaluate(settle)
            bt = await btn(); print(name, 'button when paper is out:', bt['text'], bt['op'])
            await save(f'{name}_1_out')
            await pg.mouse.click(bt['x'], bt['y'])                          # press "자세히 보기"
            print(name, 'focus on:', await pg.evaluate('window.__desk.focus.on'), '| label now:', (await btn())['text'])
            await pg.evaluate("() => { const d = window.__desk; d.focus.k = 1; d._applyCamera(); }")
            await save(f'{name}_2_detail')
            # read down the page: drag up / scroll
            await pg.mouse.move(640, 600); await pg.mouse.down(); await pg.mouse.move(640, 250, steps=6); await pg.mouse.up()
            await pg.mouse.wheel(0, 900); await pg.wait_for_timeout(100)
            print(name, 'pan after drag+scroll:', await pg.evaluate("() => { const f = window.__desk.focus, F = window.__desk._paperFrame(); return [+f.panY.toFixed(3), +F.maxPan.toFixed(3)]; }"))
            await save(f'{name}_2b_detail_scrolled')
            await pg.mouse.click(bt['x'], bt['y'])                          # "전체 보기"
            print(name, 'focus after 2nd click:', await pg.evaluate('window.__desk.focus.on'))
            await pg.evaluate("() => { const d = window.__desk; d.focus.k = 0; d._applyCamera(); }")
            await pg.evaluate("() => window.__desk.back()"); await pg.wait_for_function("!window.__desk._busy", timeout=90000)
            await pg.evaluate(settle)
            print(name, 'state after back (should stay done):', await pg.evaluate(f"window.__desk.items.{name}.state"))
            await save(f'{name}_3_desk_after')
        # reopen the read letter: it should NOT replay
        await pg.evaluate("() => window.__desk.open('letter')"); await pg.wait_for_function("!window.__desk._busy", timeout=90000)
        print('reopen read letter -> state', await pg.evaluate("window.__desk.items.letter.state"), 'time', round(await pg.evaluate("window.__desk.items.letter.tl.time()"), 2))
        print('errors:', errs)
        await b.close()
asyncio.run(main())
