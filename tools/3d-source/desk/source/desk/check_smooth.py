# frame-by-frame continuity of the document sheet during extraction -> hand-over -> presentation
import asyncio, json
from playwright.async_api import async_playwright
JS = r"""() => {
  const d = window.__desk, e = d.items.document, out = [];
  for (let t = 1.9; t <= 3.0001; t += 1 / 60) {
    e.seek(t); e.docRig.updateMatrixWorld();
    const p = e.docRig.getWorldPosition(d.camera.position.clone());
    const pz = e.docGeom.attributes.position.array; let mz = 0, sz = 0;
    for (let i = 2; i < pz.length; i += 3) { mz = Math.max(mz, Math.abs(pz[i])); sz += pz[i]; }
    out.push([t, p.y, p.z, e.docRig.rotation.x, e.docRig.rotation.y, mz, sz / (pz.length / 3)]);
  }
  return out;
}"""
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
        pg = await b.new_page(viewport={'width': 640, 'height': 400})
        await pg.goto('http://localhost:8770/index.html?ui=0'); await pg.wait_for_function('window.__ready === true', timeout=120000)
        await pg.evaluate("async () => { const d = window.__desk; d.o.focusDur = 0.05; d._render = () => {}; await d.open('document'); }")
        rows = await pg.evaluate(JS)
        names = ['y', 'z', 'rotX', 'rotY', 'maxBend', 'meanBend']
        import statistics
        for k in range(1, 7):
            v = [r[k] for r in rows]; dv = [abs(v[i + 1] - v[i]) for i in range(len(v) - 1)]
            med = statistics.median(dv) + 1e-6; worst = max(range(len(dv)), key=lambda i: dv[i])
            # a stutter = one frame step far larger than its neighbours
            nb = max(dv[max(0, worst - 2):worst] + dv[worst + 1:worst + 3] + [1e-6])
            print(f"{names[k-1]:>9}: worst step {dv[worst]:.4f} at t={rows[worst][0]:.3f}  neighbours {nb:.4f}  ratio {dv[worst]/nb:5.1f}")
        await b.close()
asyncio.run(main())
