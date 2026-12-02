import asyncio, base64, sys
from playwright.async_api import async_playwright
OUT = 'work/desk'
import os; os.makedirs(OUT, exist_ok=True)
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        pg = await b.new_page(viewport={'width': 1280, 'height': 800})
        errs = []; pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: m.type == 'error' and errs.append(m.text))
        await pg.goto('http://localhost:8770/index.html?ui=0'); await pg.wait_for_function('window.__ready === true', timeout=120000)
        shot = lambda: pg.evaluate("() => { const d = window.__desk; d._render(); return d.renderer.domElement.toDataURL('image/png'); }")
        save = lambda d, n: open(f'{OUT}/{n}.png', 'wb').write(base64.b64decode(d.split(',')[1]))
        await pg.wait_for_timeout(1500); save(await shot(), '0_desk')
        # where is each item on screen? (project root positions)
        pos = await pg.evaluate("""() => { const d = window.__desk, o = {}; for (const [n,e] of Object.entries(d.items)) { const v = e.root.getWorldPosition(d.camera.position.clone()).project(d.camera); o[n] = [(v.x+1)/2*1280, (1-v.y)/2*800]; } return o; }""")
        print('screen pos', {k: [round(a) for a in v] for k, v in pos.items()})
        print('pick letter at its centre:', await pg.evaluate(f"() => window.__desk._pick({pos['letter'][0]+150}, {pos['letter'][1]+120})"))
        print('pick document at its upper-left:', await pg.evaluate(f"() => window.__desk._pick({pos['document'][0]-120}, {pos['document'][1]-200})"))
        # orbit on the desk
        await pg.evaluate("() => { const v = window.__desk.view; v.ty = v.yaw = 0.55; v.tp = v.pitch = 0.3; window.__desk._applyCamera(); }"); save(await shot(), '1_desk_orbit')
        await pg.evaluate("() => { const v = window.__desk.view; v.ty = v.yaw = 0; v.tp = v.pitch = 0; window.__desk._applyCamera(); }")
        await pg.evaluate('() => { window.__desk.o.focusDur = 0.05; }')
        # click the letter -> it comes forward and plays; jump its timeline to points for the screenshot
        await pg.mouse.click(pos['letter'][0] + 150, pos['letter'][1] + 120)
        await pg.wait_for_function("window.__desk.items.letter.state === 'playing'", timeout=60000)
        print('active:', await pg.evaluate('window.__desk.active'))
        for t in (2.6, 4.5):
            await pg.evaluate(f"() => {{ const e = window.__desk.items.letter; e.seek({t}); const d = window.__desk; d._camSnap = true; d._stepCamDist(); d._camSnap = false; }}")
            save(await shot(), f'2_letter_{t}')
        # back to the desk, then open the document
        await pg.evaluate("() => window.__desk.back()"); await pg.wait_for_timeout(2500)
        await pg.evaluate("() => { const d = window.__desk; d._camSnap = true; d._stepCamDist(); d._camSnap = false; }"); save(await shot(), '3_back')
        print('after back active:', await pg.evaluate('window.__desk.active'), 'letter state', await pg.evaluate('window.__desk.items.letter.state'))
        await pg.evaluate("() => window.__desk.open('document')")
        await pg.wait_for_function("window.__desk.items.document.state === 'playing'", timeout=60000)
        for t in (2.2, 4.4):
            await pg.evaluate(f"() => {{ const e = window.__desk.items.document; e.seek({t}); const d = window.__desk; d._camSnap = true; d._stepCamDist(); d._camSnap = false; }}")
            save(await shot(), f'4_doc_{t}')
        await pg.evaluate("() => window.__desk.items.document._setState('done')")
        # corner curl inside the desk
        c = await pg.evaluate("""() => { const d = window.__desk, e = d.items.document; e.docRig.updateMatrixWorld();
            const v = d.camera.position.clone().set(e.docDims.W/2, -e.docDims.H/2, 0).applyMatrix4(e.docRig.matrixWorld).project(d.camera); return [(v.x+1)/2*1280, (1-v.y)/2*800]; }""")
        await pg.mouse.move(c[0] - 10, c[1] - 10); await pg.mouse.down()
        for i in range(1, 8): await pg.mouse.move(c[0] - 10 - i * 30, c[1] - 10 - i * 25)
        await pg.wait_for_timeout(200); save(await shot(), '5_doc_curl')
        print('curl active:', await pg.evaluate('!!window.__desk.items.document.curl'))
        await pg.mouse.up()
        print('errors:', errs[:5])
        await b.close()
asyncio.run(main())
