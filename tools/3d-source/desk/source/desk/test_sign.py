import asyncio, base64, os
from playwright.async_api import async_playwright
OUT = 'work/sign'; os.makedirs(OUT, exist_ok=True)
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        pg = await b.new_page(viewport={'width': 1280, 'height': 800})
        errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto('http://localhost:8770/index.html'); await pg.wait_for_function('window.__ready === true', timeout=120000)
        settle = "() => { const d = window.__desk; d._camSnap = true; d._stepCamDist(); d._camSnap = false; d._applyCamera(); d._render(); d._btnShown = null; d._syncButton(); }"
        canvas = lambda: pg.evaluate("() => { const d = window.__desk; d._render(); return d.renderer.domElement.toDataURL('image/png'); }")
        async def save(n, page=False):
            if page: await pg.screenshot(path=f'{OUT}/{n}.png')
            else: open(f'{OUT}/{n}.png', 'wb').write(base64.b64decode((await canvas()).split(',')[1]))
        await pg.evaluate("() => { window.__desk.o.focusDur = 0.05; }")
        # --- letter: half fold, 80% paper
        await pg.evaluate("() => window.__desk.open('letter')")
        await pg.wait_for_function("window.__desk.items.letter.state === 'playing'", timeout=90000)
        dims = await pg.evaluate("() => { const L = window.__desk.items.letter.letterDims; return [+L.LW.toFixed(3), +L.ht.toFixed(3), +L.hm.toFixed(3), +L.hb.toFixed(3)]; }")
        print('letter dims [width, top half, bottom half, third]:', dims, '| bottom panel:', await pg.evaluate('!!window.__desk.items.letter.panelBot'))
        for t in (4.5,):
            await pg.evaluate(f"() => {{ window.__desk.items.letter.seek({t}); }}"); await pg.evaluate(settle); await save(f'L_{t:.2f}')
        await pg.evaluate("() => window.__desk.items.letter._setState('done')")
        # --- document
        await pg.evaluate("() => window.__desk.open('document')")
        await pg.wait_for_function("window.__desk.items.document.state === 'playing'", timeout=90000)
        await pg.evaluate("() => { const e = window.__desk.items.document; e.seek(4.4); e._setState('done'); }"); await pg.evaluate(settle)
        await pg.wait_for_timeout(300)
        ask = await pg.evaluate("() => { const d = window.__desk, r = d.btnYes.getBoundingClientRect(); return { visible: d.askBox.style.opacity, text: d.askText.textContent, yes: [r.x + r.width/2, r.y + r.height/2] }; }")
        print('consent prompt:', ask)
        await save('D_prompt', page=True)
        # mid-signature snapshot (pen half way), then the real flow via the 예 button
        await pg.mouse.click(*ask['yes'])
        print('after 예: signing =', await pg.evaluate('window.__desk._signing'), '| active =', await pg.evaluate('window.__desk.active'))
        await pg.wait_for_function("window.__desk.items.document.sig.mask !== null", timeout=120000)
        for pp in (0.15, 0.35, 0.55, 0.8):
            await pg.evaluate(f"() => {{ const d = window.__desk, e = d.items.document; d.focus.k = 1; const F = d._paperFrame(true); d.focus.panY = -F.maxPan; d._applyCamera(); e._drawSig({pp}); }}")
            await save(f'D_sign_{pp}')
        await pg.wait_for_function("window.__desk.items.document.signed === true", timeout=240000)
        await pg.evaluate("() => { const d = window.__desk; d.focus.k = 1; const F = d._paperFrame(true); d.focus.panY = -F.maxPan; d._applyCamera(); }")
        await save('D_signed'); await save('D_signed_page', page=True)
        btn = await pg.evaluate("() => { const d = window.__desk, r = d.btn.getBoundingClientRect(); return { focus: d.focus.on, label: d.btn.textContent, opacity: d.bar.style.opacity, rect: [Math.round(r.x), Math.round(r.y), Math.round(r.width)] }; }")
        print('reading-mode button:', btn)
        await pg.evaluate("() => { const d = window.__desk; d.focus.panY = 0; d._applyCamera(); d._placeButtons(); }")
        btn2 = await pg.evaluate("() => { const r = window.__desk.btn.getBoundingClientRect(); return [Math.round(r.x), Math.round(r.y)]; }")
        print('after panning to top, button at:', btn2)
        await save('D_reading_top_page', page=True)
        print('signed:', await pg.evaluate('window.__desk.items.document.signed'), '| prompt now:', await pg.evaluate("window.__desk.askBox.style.opacity"))
        print('errors:', errs)
        await b.close()
asyncio.run(main())
