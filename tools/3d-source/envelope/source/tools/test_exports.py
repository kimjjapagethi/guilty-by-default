# exercises the in-browser exporters, the click guard, reset and replay
import asyncio, base64
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        pg = await b.new_page(viewport={'width': 900, 'height': 560})
        errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto('http://localhost:8766/index.html?ui=0'); await pg.wait_for_function('window.__ready === true', timeout=90000)
        # click -> plays; second click ignored; finishes
        await pg.mouse.click(450, 280)
        st1 = await pg.evaluate('window.__env.state')
        again = await pg.evaluate('window.__env.play()')
        await pg.wait_for_timeout(4000)
        prog = await pg.evaluate('window.__env.tl.time()')
        print('timeline advancing after click:', round(prog, 3))
        await pg.evaluate('window.__env.tl.time(4.45)')   # software GL is slow; jump close to the end
        await pg.wait_for_function("window.__env.state === 'done'", timeout=60000)
        t_end = await pg.evaluate('window.__env.tl.time()')
        await pg.evaluate('window.__env.reset()')
        st2 = await pg.evaluate('[window.__env.state, window.__env.tl.time()]')
        print('after click:', st1, '| second play() accepted:', again, '| end time:', round(t_end, 3), '| after reset:', st2)
        z = await pg.evaluate('''async () => { const b = await window.__env.exportPNGSequence({ fps: 4, width: 480, height: 270 });
            const a = new Uint8Array(await b.arrayBuffer()); let s=''; for (let i=0;i<a.length;i+=0x8000) s+=String.fromCharCode.apply(null,a.subarray(i,i+0x8000)); return btoa(s); }''')
        open('work/test_seq.zip', 'wb').write(base64.b64decode(z))
        try:
            w = await pg.evaluate('''async () => { const b = await window.__env.exportWebM({ fps: 6, width: 320, height: 180 });
                const a = new Uint8Array(await b.arrayBuffer()); let s=''; for (let i=0;i<a.length;i+=0x8000) s+=String.fromCharCode.apply(null,a.subarray(i,i+0x8000)); return btoa(s); }''')
            open('work/test_browser.webm', 'wb').write(base64.b64decode(w)); print('webm ok')
        except Exception as e: print('webm export error:', str(e)[:300])
        print('errors:', errs)
        await b.close()
asyncio.run(main())
