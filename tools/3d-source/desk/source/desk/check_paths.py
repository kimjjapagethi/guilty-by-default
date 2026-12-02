# Sample every transition in the browser and measure the closest approach between the two
# envelopes in 3D (oriented boxes incl. thickness). Collision = boxes overlap in xy while their
# depth slabs overlap.
import asyncio, json
from playwright.async_api import async_playwright
JS = r"""async (seq) => {
  const d = window.__desk, L = d.items.letter, D = d.items.document;
  const THREE_V = d.camera.position.constructor;
  const box = (e, w, h, zmin, zmax) => { e.root.updateMatrixWorld(); const pts = [];
    const sc = e.root.scale.x; for (const [x, y] of [[-w/2,-h/2],[w/2,-h/2],[w/2,h/2],[-w/2,h/2]]) pts.push(new THREE_V(x / sc, y / sc, 0).applyMatrix4(e.root.matrixWorld));
    return { pts, z0: e.root.position.z + zmin, z1: e.root.position.z + zmax }; };
  const sat = (A, B) => { // separating axis test on xy quads
    const polys = [A, B];
    for (const P of polys) for (let i = 0; i < 4; i++) { const a = P[i], b = P[(i+1)%4]; const nx = -(b.y-a.y), ny = b.x-a.x;
      const pr = (Q) => Q.map((q) => q.x*nx + q.y*ny); const pa = pr(A), pb = pr(B);
      if (Math.max(...pa) < Math.min(...pb) || Math.max(...pb) < Math.min(...pa)) return false; }
    return true; };
  const log = [];
  const sample = (label) => {
    // envelope thickness incl. seal/flap (~0.09) ; the open one is closed again before moving
    const th = (e) => (e.state === 'idle' ? 0.10 : 0.24);   // an open item carries its paper in front (incl. flutter/bend)
    const sl = L.root.scale.x; const a = box(L, 3.0 * sl, 2.0 * sl, -0.01, th(L) * sl), b = box(D, 2.4, 3.4, -0.01, th(D));
    const xy = sat(a.pts, b.pts), zov = !(a.z1 < b.z0 || b.z1 < a.z0);
    log.push({ label, t: performance.now(), xy, zov, hit: xy && zov, lz: +L.root.position.z.toFixed(3), dz: +D.root.position.z.toFixed(3) });
  };
  for (const step of seq) {
    const p = step[0] === 'back' ? d.back() : d.open(step[0]);
    let done = false; p.then(() => (done = true));
    while (!done) { sample(step[0]); await new Promise((r) => setTimeout(r, 15)); }
    sample(step[0] + ':end');
    // let the opened one play a bit, then jump to the end so the next transition starts from its final state
    if (step[0] !== 'back') { const e = d.items[step[0]]; e.seek(e.o.timing.end); e._setState('done'); }
  }
  return log;
}"""
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
        pg = await b.new_page(viewport={'width': 640, 'height': 400})
        await pg.goto('http://localhost:8770/index.html?ui=0'); await pg.wait_for_function('window.__ready === true', timeout=120000)
        await pg.evaluate("() => { const d = window.__desk; d.o.focusDur = 0.9; d.o.closeSpeed = 6; d._render = () => {}; }")   # no drawing: real-time tween sampling
        log = await pg.evaluate(JS, [['document'], ['letter'], ['back'], ['letter'], ['document'], ['back'], ['letter'], ['back']])
        from collections import OrderedDict
        res = OrderedDict()
        for r in log:
            k = r['label'].split(':')[0]; res.setdefault(len(res) if False else k + '#' + str(sum(1 for x in res if x.startswith(k))), None)
        seg, cur = [], None
        for r in log:
            lab = r['label'].split(':')[0]
            if cur is None or cur['label'] != lab or cur.get('ended'):
                cur = {'label': lab, 'n': 0, 'hits': 0}; seg.append(cur)
            cur['n'] += 1; cur['hits'] += r['hit']
            if r['label'].endswith(':end'): cur['ended'] = True; cur['final'] = (r['lz'], r['dz'])
        for s_ in seg: print(f"{s_['label']:>9}: samples={s_['n']:3d} collisions={s_['hits']}  final z (letter, doc)={s_.get('final')}")
        await b.close()
asyncio.run(main())
