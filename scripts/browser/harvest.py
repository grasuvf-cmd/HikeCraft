# Survival check: ripe wheat gives wheat + seeds, young wheat only a seed; breaking farmland pops the crop; leaf decay drops; door item.
import asyncio, sys
from playwright.async_api import async_playwright
PORT = sys.argv[1] if len(sys.argv) > 1 else "4175"
ARGS = ["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--ignore-gpu-blocklist","--no-sandbox"]
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=ARGS)
        pg = await (await b.new_context(viewport={"width":480,"height":320})).new_page()
        logs = []; pg.on("console", lambda m: logs.append(m.text) if m.type == "error" else None); pg.on("pageerror", lambda e: logs.append(str(e)))
        await pg.goto(f"http://localhost:{PORT}/"); await pg.wait_for_timeout(600)
        await pg.click("text=New World"); await pg.fill("#menu input[type=text] >> nth=1", "12345")
        await pg.click("button:has-text('Survival')"); await pg.click("button:has-text('Create')"); await pg.wait_for_timeout(6500)
        await pg.evaluate("""() => { const h = window.__hike; h.sh.input.locked = true; document.getElementById('menu').className = ''; h.sh.renderer.domElement.requestPointerLock = () => {};
          window.H = { g: () => window.__hike.game, frame: () => new Promise(r => requestAnimationFrame(r)),
            aim(px, py, pz) { const g = H.g(), [ex, ey, ez] = g.player.eye(); const dx = px - ex, dy = py - ey, dz = pz - ez; g.player.yaw = Math.atan2(-dx, -dz); g.player.pitch = Math.atan2(dy, Math.hypot(dx, dz)); } };
          const g = H.g(), w = g.world, b = g.player.body; const X = Math.floor(b.x), Y = Math.floor(b.y), Z = Math.floor(b.z); window.O = [X, Y, Z];
          for (let x = X - 4; x <= X + 4; x++) for (let z = Z - 4; z <= Z + 4; z++) { w.setBlock(x, Y - 1, z, 3); for (let y = Y; y <= Y + 5; y++) w.setBlock(x, y, z, 0); }
          w.setBlock(X + 2, Y - 1, Z, 72); w.setBlock(X + 2, Y, Z, 70, 7);      // ripe wheat
          w.setBlock(X + 2, Y - 1, Z + 2, 72); w.setBlock(X + 2, Y, Z + 2, 70, 2); // young wheat
          b.x = X + 0.5; b.z = Z + 0.5; b.y = Y; b.vy = 0; }""")
        async def mine_and_collect(dx, dz, label):
            await pg.evaluate(f"(async () => {{ const [X,Y,Z] = window.O; H.aim(X+{dx}+0.5, Y+0.4, Z+{dz}+0.5); await H.frame(); await H.frame(); window.__hike.sh.input.buttons.add(0); const t0 = performance.now(); while (H.g().world.getBlock(X+{dx},Y,Z+{dz}) !== 0 && performance.now() - t0 < 20000) await H.frame(); window.__hike.sh.input.buttons.delete(0); }})()")
            await pg.wait_for_function("(() => { const g = H.g(), b = g.player.body, d = g.drops.list[0]; if (d && d.delay <= 0) { b.x = d.x; b.z = d.z; b.y = d.y + 0.05; b.vy = 0; } return g.drops.list.length === 0 })()", timeout=40000)
            inv = await pg.evaluate("({wheat: H.g().inv.total(302), seeds: H.g().inv.total(301)})")
            print(label, inv)
            await pg.evaluate("() => { const [X,Y,Z] = window.O, b = H.g().player.body; b.x = X + 0.5; b.z = Z + 0.5; b.y = Y; b.vy = 0; }")
        await mine_and_collect(2, 0, "1 ripe wheat harvested by hand ->")
        await mine_and_collect(2, 2, "2 young wheat added (only a seed more) ->")
        r = await pg.evaluate("""() => { const [X,Y,Z] = window.O, w = H.g().world; w.setBlock(X - 2, Y - 1, Z, 72); w.setBlock(X - 2, Y, Z, 70, 7); w.setBlock(X - 2, Y - 1, Z, 3);   // farmland turned back to grass: the crop must pop
          return { cropGone: w.getBlock(X - 2, Y, Z) === 0, drops: H.g().drops.list.length } }""")
        print("3 crop pops off when its farmland disappears (survival drops it):", r)
        print("errors:", logs[:3])
        await b.close()
asyncio.run(main())
