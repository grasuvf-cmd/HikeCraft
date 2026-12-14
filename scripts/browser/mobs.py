# Browser E2E for Session 8a: natural spawning, a showcase screenshot, combat + drops + eating, save/reload with mobs.
# Usage: start `npx vite preview --port 4175`, then `python3 scripts/browser/mobs.py [port]`
import asyncio, sys
from playwright.async_api import async_playwright
PORT = sys.argv[1] if len(sys.argv) > 1 else "4175"
ARGS = ["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--ignore-gpu-blocklist","--no-sandbox"]
HELPERS = """
window.H = { g: () => window.__hike.game, frame: () => new Promise(r => requestAnimationFrame(r)),
  type: (id) => window.__hike.mobTypes.find(t => t.id === id),
  aim(px, py, pz) { const g = H.g(), [ex, ey, ez] = g.player.eye(); const dx = px - ex, dy = py - ey, dz = pz - ez; g.player.yaw = Math.atan2(-dx, -dz); g.player.pitch = Math.atan2(dy, Math.hypot(dx, dz)); } };
"""
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=ARGS)
        pg = await (await b.new_context(viewport={"width":760,"height":480})).new_page()
        logs = []
        pg.on("console", lambda m: logs.append(f"{m.type}: {m.text}") if m.type in ("error","warning") else None)
        pg.on("pageerror", lambda e: logs.append(f"PAGEERROR: {e}"))
        await pg.goto(f"http://localhost:{PORT}/"); await pg.wait_for_timeout(600)
        await pg.click("text=New World"); await pg.fill("#menu input[type=text] >> nth=0", "Mobs"); await pg.fill("#menu input[type=text] >> nth=1", "12345")
        await pg.click("button:has-text('Survival')"); await pg.click("button:has-text('Create')"); await pg.wait_for_timeout(6500)
        await pg.evaluate("() => { const h = window.__hike; h.sh.input.locked = true; document.getElementById('menu').className = ''; h.sh.renderer.domElement.requestPointerLock = () => {}; }")
        await pg.evaluate(HELPERS)
        # 1 natural spawning near the player while playing
        await pg.wait_for_function("H.g().mobs.list.length >= 3", timeout=120000)
        info = await pg.evaluate("(() => { const L = H.g().mobs.list, b = H.g().player.body; const kinds = {}; for (const m of L) kinds[m.type.id] = (kinds[m.type.id] || 0) + 1; return { n: L.length, kinds, nearest: Math.round(Math.min(...L.map(m => Math.hypot(m.x - b.x, m.z - b.z)))) } })()")
        print("1 animals appeared by themselves:", info)
        # clear a grass platform; line up one of each species in front of the camera
        await pg.evaluate("""() => { const g = H.g(), w = g.world, b = g.player.body; const X = Math.floor(b.x), Y = Math.floor(b.y), Z = Math.floor(b.z); window.O = [X, Y, Z];
          g.mobs.list.length = 0;
          for (let x = X - 9; x <= X + 9; x++) for (let z = Z - 9; z <= Z + 9; z++) { w.setBlock(x, Y - 1, z, 3); for (let y = Y; y <= Y + 8; y++) w.setBlock(x, y, z, 0); }
          b.x = X + 0.5; b.z = Z + 0.5; b.y = Y; b.vy = 0; g.player.yaw = 0; g.player.pitch = -0.12;
          const kinds = ['cow', 'sheep', 'pig', 'chicken']; kinds.forEach((k, i) => { const m = g.mobs.spawn(H.type(k), X - 3 + i * 2 + 0.5, Y, Z - 5.5); m.heading = Math.PI + (i - 1.5) * 0.35; m.timer = 1e9; }); }""")
        await pg.wait_for_timeout(4500)
        await pg.screenshot(path="/tmp/s8_mobs.png", timeout=90000)
        # 2 a walking herd (to see the legs move)
        await pg.evaluate("""() => { const g = H.g(), [X, Y, Z] = window.O; for (const m of g.mobs.list) { m.state = 'wander'; m.timer = 30; m.tx = m.x + 6; m.tz = m.z; } }""")
        await pg.wait_for_timeout(2500)
        await pg.screenshot(path="/tmp/s8_walk.png", timeout=90000)
        # 3 combat: a diamond sword kills a cow in a few hits; drops appear and can be picked up
        await pg.evaluate("""() => { const g = H.g(), [X, Y, Z] = window.O; g.mobs.list.length = 0; g.inv.set(0, { id: 289, n: 1, dmg: 0 }); g.interaction.selected = 0;
          const m = g.mobs.spawn(H.type('cow'), X + 3.5, Y, Z + 0.5); m.timer = 1e9; window.__cow = m; window.__hits = 0; const hp0 = m.hp; window.__hp0 = hp0; }""")
        await pg.evaluate("""(async () => { const g = H.g(), m = window.__cow, inp = window.__hike.sh.input; inp.buttons.add(0); const t0 = performance.now();
          while (m.state !== 'dead' && performance.now() - t0 < 60000) { const b = g.player.body; b.x = m.x - 1.4; b.z = m.z; b.y = m.y; b.vy = 0; H.aim(m.x, m.y + m.h * 0.5, m.z); await H.frame(); }
          inp.buttons.delete(0); })()""")
        r = await pg.evaluate("({ state: window.__cow.state, hp0: window.__hp0, drops: H.g().drops.list.map(d => [d.stack.id, d.stack.n]), swordDmg: H.g().inv.get(0) && H.g().inv.get(0).dmg })")
        print("3 cow killed by sword (diamond sword = 7 dmg, cow hp 10 -> 2 hits). state/drops/sword wear:", r)
        await pg.wait_for_function("(() => { const g = H.g(), b = g.player.body; const d = g.drops.list[0]; if (d && d.delay <= 0) { b.x = d.x; b.z = d.z; b.y = d.y + 0.05; b.vy = 0; } return g.drops.list.length === 0 })()", timeout=40000)
        inv = await pg.evaluate("({ beef: H.g().inv.total(303), leather: H.g().inv.total(311) })")
        print("   picked up:", inv)
        # 4 eating raw beef restores hunger
        await pg.evaluate("() => { const g = H.g(); g.vitals.hunger = 8; g.vitals.saturation = 0; g.inv.set(1, { id: 303, n: 2, dmg: 0 }); g.interaction.selected = 1; window.__hike.sh.input.buttons.add(2); }")
        await pg.wait_for_function("H.g().vitals.hunger > 8", timeout=60000)
        await pg.evaluate("window.__hike.sh.input.buttons.delete(2)")
        print("4 ate raw beef: hunger 8 ->", await pg.evaluate("H.g().vitals.hunger"))
        # 5 fps with a crowd
        await pg.evaluate("""() => { const g = H.g(), [X, Y, Z] = window.O; g.mobs.list.length = 0; for (let i = 0; i < 40; i++) { const m = g.mobs.spawn(H.type(['cow','pig','sheep','chicken'][i % 4]), X - 6 + (i % 10) * 1.2, Y, Z - 8 + Math.floor(i / 10) * 1.5); m.state = 'wander'; m.timer = 30; m.tx = m.x + 4; m.tz = m.z + 2; } g.player.yaw = 0; g.player.pitch = -0.1; }""")
        await pg.wait_for_timeout(5000)
        print("5 with 40 animals on screen the debug line reads:", (await pg.inner_text("#debug")).splitlines()[0])
        # 6 saving keeps the animals
        await pg.evaluate("""() => { const g = H.g(), [X, Y, Z] = window.O; g.mobs.list.length = 0; ['cow','pig','sheep','chicken'].forEach((k, i) => { const m = g.mobs.spawn(H.type(k), X + 1.5 + i, Y, Z + 3.5); m.timer = 1e9; m.hp = 3 + i; }); }""")
        ok = await pg.evaluate("H.g().save()")
        await pg.reload(); await pg.wait_for_timeout(1000)
        await pg.click("button:has-text('Play')"); await pg.wait_for_timeout(7000)
        await pg.evaluate(HELPERS)
        r = await pg.evaluate("""(() => { const L = H.g().mobs.list.filter(m => Math.abs(m.z - (window.O ? 0 : 0)) < 1e9).map(m => [m.type.id, m.hp]); return L.slice(0, 8) })()""")
        print("6 saved:", ok, "| animals after reload (some are new spawns):", r)
        print("ERRORS:", logs[:5])
        await b.close()
asyncio.run(main())
