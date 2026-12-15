# Browser E2E for Session 8b: breeding + babies, shearing + regrowth, eggs, beds (place, daytime refusal, sleep, respawn), save/reload.
# Usage: start `npx vite preview --port 4175`, then `python3 scripts/browser/mobs2.py [port]`
import asyncio, sys
from playwright.async_api import async_playwright
PORT = sys.argv[1] if len(sys.argv) > 1 else "4175"
ARGS = ["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--ignore-gpu-blocklist","--no-sandbox"]
HELPERS = """
window.H = { g: () => window.__hike.game, frame: () => new Promise(r => requestAnimationFrame(r)),
  type: (id) => window.__hike.mobTypes.find(t => t.id === id),
  aim(px, py, pz) { const g = H.g(), [ex, ey, ez] = g.player.eye(); const dx = px - ex, dy = py - ey, dz = pz - ez; g.player.yaw = Math.atan2(-dx, -dz); g.player.pitch = Math.atan2(dy, Math.hypot(dx, dz)); },
  async press(btn) { const g = H.g(), inp = window.__hike.sh.input; while (g.interaction.cooldown > 0) await H.frame();
    inp.buttons.add(btn); const t0 = performance.now(); while (g.interaction.cooldown <= 0 && performance.now() - t0 < 12000) await H.frame(); inp.buttons.delete(btn); await H.frame(); },
  async useOn(id, n, tx, ty, tz) { const g = H.g(); g.inv.set(0, { id, n, dmg: 0 }); g.interaction.selected = 0; H.aim(tx, ty, tz); await H.frame(); await H.frame(); await H.press(2); },
};
"""
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=ARGS)
        pg = await (await b.new_context(viewport={"width":760,"height":480})).new_page()
        logs = []
        pg.on("console", lambda m: logs.append(f"{m.type}: {m.text}") if m.type in ("error","warning") else None)
        pg.on("pageerror", lambda e: logs.append(f"PAGEERROR: {e}"))
        await pg.goto(f"http://localhost:{PORT}/"); await pg.wait_for_timeout(600)
        await pg.click("text=New World"); await pg.fill("#menu input[type=text] >> nth=0", "Farm"); await pg.fill("#menu input[type=text] >> nth=1", "12345")
        await pg.click("button:has-text('Survival')"); await pg.click("button:has-text('Create')"); await pg.wait_for_timeout(6500)
        await pg.evaluate("() => { const h = window.__hike; h.sh.input.locked = true; document.getElementById('menu').className = ''; h.sh.renderer.domElement.requestPointerLock = () => {}; }")
        await pg.evaluate(HELPERS)
        await pg.evaluate("""() => { const g = H.g(), w = g.world, b = g.player.body; const X = Math.floor(b.x), Y = Math.floor(b.y), Z = Math.floor(b.z); window.O = [X, Y, Z];
          g.mobs.list.length = 0;
          for (let x = X - 10; x <= X + 10; x++) for (let z = Z - 10; z <= Z + 10; z++) { w.setBlock(x, Y - 1, z, 3); for (let y = Y; y <= Y + 8; y++) w.setBlock(x, y, z, 0); }
          b.x = X + 0.5; b.z = Z + 0.5; b.y = Y; b.vy = 0; g.player.yaw = 0; g.player.pitch = -0.1; window.__spawnFrozen = (k, dx, dz) => { const m = g.mobs.spawn(H.type(k), X + dx + 0.5, Y, Z + dz + 0.5); m.timer = 1e9; m.heading = Math.PI; return m; }; }""")

        # 1 breeding
        await pg.evaluate("""() => { window.__c1 = __spawnFrozen('cow', -2, -4); window.__c2 = __spawnFrozen('cow', 2, -4); }""")
        for k in ("__c1", "__c2"):
            await pg.evaluate(f"(async () => {{ const m = window.{k}; const b = H.g().player.body; b.x = m.x; b.z = m.z + 2.2; b.y = m.y; b.vy = 0; await H.useOn(301 + 0, 0, 0, 0, 0).catch(() => null); }})()") if False else None
            await pg.evaluate(f"""(async () => {{ const g = H.g(), m = window.{k}, b = g.player.body; b.x = m.x; b.z = m.z + 2.2; b.y = m.y; b.vy = 0;
              await H.useOn(302, 8, m.x, m.y + 0.7, m.z); }})()""")
        r = await pg.evaluate("({ love: [window.__c1.love, window.__c2.love].map(v => Math.round(v)), wheatLeft: H.g().inv.get(0) && H.g().inv.get(0).n })")
        print("1 fed both cows with wheat (love ~30 s each; wheat 8 -> left):", r)
        await pg.evaluate("() => { const g = H.g(), [X,Y,Z] = window.O; g.player.body.x = X + 0.5; g.player.body.z = Z + 3.5; g.player.yaw = 0; g.player.pitch = -0.25; for (const m of [window.__c1, window.__c2]) { m.timer = 0.1; } }")
        await pg.wait_for_function("H.g().mobs.list.some(m => m.baby)", timeout=150000)
        r = await pg.evaluate("(() => { const c = H.g().mobs.list.find(m => m.baby); return { babyScale: c.scale, size: [c.w, c.h].map(v => Math.round(v * 100) / 100), age: Math.round(c.age), parents: [window.__c1.breedCd, window.__c2.breedCd].map(v => Math.round(v)), love: [window.__c1.love, window.__c2.love] } })()")
        print("2 a calf was born:", r)
        await pg.wait_for_timeout(2500)
        await pg.screenshot(path="/tmp/s8b_calf.png", timeout=90000)

        # 3 shearing
        await pg.evaluate("""() => { const g = H.g(); g.mobs.list.length = 0; window.__s1 = __spawnFrozen('sheep', -1, -3); window.__s2 = __spawnFrozen('sheep', 1.5, -3); g.drops.list.length = 0; const b = g.player.body; b.x = window.__s1.x; b.z = window.__s1.z + 2.0; }""")
        await pg.evaluate("""(async () => { const m = window.__s1; await H.useOn(313, 1, m.x, m.y + 0.7, m.z); })()""")
        r = await pg.evaluate("({ sheared: window.__s1.sheared, other: window.__s2.sheared, wool: H.g().drops.list.filter(d => d.stack.id === 73).reduce((a, d) => a + d.stack.n, 0), shearsWear: H.g().inv.get(0) && H.g().inv.get(0).dmg })")
        print("3 sheared one sheep (1-3 wool dropped, shears wear 1):", r)
        await pg.evaluate("""(async () => { const m = window.__s1; await H.useOn(313, 1, m.x, m.y + 0.7, m.z); })()""")
        print("   shearing it again does nothing: wool drops still", await pg.evaluate("H.g().drops.list.filter(d => d.stack.id === 73).reduce((a, d) => a + d.stack.n, 0)"), "| shears wear", await pg.evaluate("H.g().inv.get(0) && H.g().inv.get(0).dmg"))
        await pg.evaluate("() => { const g = H.g(), [X,Y,Z] = window.O; g.player.body.x = X + 0.5; g.player.body.z = Z + 0.5; g.player.yaw = 0; g.player.pitch = -0.2; window.__s1.timer = 1e9; }")
        await pg.wait_for_timeout(3000)
        await pg.screenshot(path="/tmp/s8b_shear.png", timeout=90000)
        # 4 regrowth by grazing
        await pg.evaluate("() => { const m = window.__s1; m.state = 'idle'; m.timer = 0.5; }")
        await pg.wait_for_function("!window.__s1.sheared", timeout=120000)
        print("4 the sheared sheep grazed (grass under it became dirt) and its wool grew back; dirt under it:", await pg.evaluate("(() => { const m = window.__s1; return H.g().world.getBlock(Math.floor(m.x), Math.floor(m.y) - 1, Math.floor(m.z)) })()"), "(2 = dirt)")

        # 5 eggs
        await pg.evaluate("() => { const g = H.g(); g.drops.list.length = 0; const c = __spawnFrozen('chicken', 0, -2); c.eggT = 0.2; }")
        await pg.wait_for_function("H.g().drops.list.some(d => d.stack.id === 315)", timeout=40000)
        print("5 a chicken laid an egg (item 315 dropped)")

        # 6 beds
        await pg.evaluate("() => { const g = H.g(), [X,Y,Z] = window.O; g.mobs.list.length = 0; const b = g.player.body; b.x = X + 0.5; b.z = Z + 0.5; b.y = Y; b.vy = 0; g.player.yaw = -Math.PI / 2; g.sky.time = 0.3; }")
        await pg.evaluate("(async () => { const [X,Y,Z] = window.O; await H.useOn(314, 1, X + 2.5, Y, Z + 0.5); })()")
        r = await pg.evaluate("(() => { const [X,Y,Z] = window.O, w = H.g().world; return { foot: [w.getBlock(X+2, Y, Z), w.getMeta(X+2, Y, Z)], head: [w.getBlock(X+3, Y, Z), w.getMeta(X+3, Y, Z)] } })()")
        print("6 bed placed facing +x (74 = foot, 75 = head, meta 0 = toward +x):", r)
        await pg.evaluate("(async () => { const [X,Y,Z] = window.O; H.g().inv.set(0, null); H.aim(X + 2.5, Y + 0.3, Z + 0.5); await H.frame(); await H.frame(); await H.press(2); })()")
        print("   right-click in the DAYTIME:", await pg.evaluate("({ toast: document.getElementById('toast').textContent, time: H.g().sky.time.toFixed(2), bed: H.g().bed })"))
        await pg.evaluate("() => { H.g().sky.time = 0.7; }")
        await pg.evaluate("(async () => { const [X,Y,Z] = window.O; H.aim(X + 2.5, Y + 0.3, Z + 0.5); await H.frame(); await H.frame(); await H.press(2); })()")
        print("   right-click at NIGHT (time 0.7):", await pg.evaluate("({ toast: document.getElementById('toast').textContent, time: H.g().sky.time.toFixed(2), bed: H.g().bed })"))
        await pg.evaluate("() => { const g = H.g(), [X,Y,Z] = window.O; g.player.body.x = X - 8.5; g.player.body.z = Z + 6.5; g.vitals.damage(99, 'void', true); }")
        await pg.wait_for_timeout(800)
        await pg.evaluate("() => { H.g().respawn(); }")
        r = await pg.evaluate("(() => { const g = H.g(), [X,Y,Z] = window.O, b = g.player.body; return { dist: Math.round(Math.hypot(b.x - (X + 3.5), b.z - (Z + 0.5)) * 10) / 10, hp: g.vitals.health, dead: g.vitals.dead } })()")
        print("7 died far away, respawned next to the bed:", r)
        await pg.screenshot(path="/tmp/s8b_bed.png", timeout=90000)
        # save + reload: bed, a calf, a sheared sheep
        await pg.evaluate("""() => { const g = H.g(); g.mobs.list.length = 0; const c = g.mobs.spawn(H.type('cow'), 5.5, 65, 5.5, Math.random, undefined, undefined, -600); c.timer = 1e9; const s = g.mobs.spawn(H.type('sheep'), 7.5, 65, 5.5); s.sheared = true; s.timer = 1e9; }""")
        ok = await pg.evaluate("H.g().save()")
        await pg.reload(); await pg.wait_for_timeout(1000)
        await pg.click("button:has-text('Play')"); await pg.wait_for_timeout(7000)
        await pg.evaluate(HELPERS)
        r = await pg.evaluate("(() => { const L = H.g().mobs.list; const calf = L.find(m => m.baby && m.type.id === 'cow'), sh = L.find(m => m.sheared); return { bed: H.g().bed, calf: calf ? [calf.scale, Math.round(calf.age)] : null, shearedSheep: !!sh } })()")
        print("8 saved:", ok, "| after reload:", r)
        print("ERRORS:", logs[:5])
        await b.close()
asyncio.run(main())
