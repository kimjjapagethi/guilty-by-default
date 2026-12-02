import asyncio, os
from playwright.async_api import async_playwright
OUT = 'work/ui'; os.makedirs(OUT, exist_ok=True)
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        pg = await b.new_page(viewport={'width': 1280, 'height': 800})
        errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto('http://localhost:8770/index.html'); await pg.wait_for_function('window.__ready === true', timeout=120000)
        settle = "() => { const d = window.__desk; d._camSnap = true; d._stepCamDist(); d._camSnap = false; d._applyCamera(); d._render(); d._btnShown = null; d._syncButton(); }"
        info = "() => { const d = window.__desk, r = (b) => { const q = b.getBoundingClientRect(); return [b.textContent, Math.round(q.x), Math.round(q.y), Math.round(q.width)]; }; return { shown: d.bar.style.opacity, a: r(d.btn), b: r(d.btnOther), other: d.btnOther.style.display }; }"
        paperBottom = """(n) => { const d = window.__desk, P = d._paperOf(n); P.rig.updateMatrixWorld(); const v = d.camera.position.clone().set(0, P.bottom, 0).applyMatrix4(P.rig.matrixWorld).project(d.camera); return Math.round((1 - v.y) / 2 * 800); }"""
        await pg.evaluate("() => { window.__desk.o.focusDur = 0.05; }"); await pg.evaluate(settle)
        await pg.screenshot(path=f'{OUT}/0_desk.png')
        for name, end in (('letter', 4.5), ('document', 4.4)):
            other = 'document' if name == 'letter' else 'letter'
            if name == 'letter': await pg.evaluate(f"() => window.__desk.open('{name}')")
            else:
                bi = await pg.evaluate(info); await pg.mouse.click(bi['b'][1] + bi['b'][3] / 2, bi['b'][2] + 20)   # "남은 서류 열기"
            await pg.wait_for_function(f"window.__desk.active === '{name}' && !window.__desk._busy", timeout=90000)
            await pg.evaluate(f"() => {{ const e = window.__desk.items.{name}; if (e.state !== 'done') {{ e.seek({end}); e._setState('done'); }} }}")
            await pg.evaluate(settle); await pg.wait_for_timeout(400)
            bi = await pg.evaluate(info); pb = await pg.evaluate(paperBottom, name)
            print(name, 'buttons', bi, '| paper bottom y', pb)
            await pg.screenshot(path=f'{OUT}/{1 if name=="letter" else 2}_{name}_open.png')
        # click the nearby (aside) letter directly on the canvas
        pos = await pg.evaluate("""() => { const d = window.__desk, e = d.items.letter; const v = e.root.getWorldPosition(d.camera.position.clone()).project(d.camera); return [(v.x+1)/2*1280, (1-v.y)/2*800]; }""")
        print('aside letter on screen at', [round(x) for x in pos], 'pick:', await pg.evaluate(f"() => window.__desk._pick({pos[0]}, {pos[1]})"))
        await pg.mouse.click(min(pos[0], 1270), pos[1])
        await pg.wait_for_function("window.__desk.active === 'letter' && !window.__desk._busy", timeout=90000)
        await pg.evaluate(settle); await pg.wait_for_timeout(300)
        print('after clicking aside letter: active', await pg.evaluate('window.__desk.active'), '| other button:', (await pg.evaluate(info))['b'][0])
        await pg.screenshot(path=f'{OUT}/3_back_to_letter.png')
        print('errors:', errs)
        await b.close()
asyncio.run(main())
