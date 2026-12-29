# Browser E2E for Session 9a: three hostile creatures, chase + damage + knockback, armor (equip by right-click and shift-click, HUD),
# killing one, daylight burning, natural night spawning, death, save/reload.
# Usage: start `npx vite preview --port 4175`, then `python3 scripts/browser/hostile.py [port]`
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
  async useOn(id, n, tx, ty, tz) { const g = H.g(); g.inv.set(0, { id, n, dmg: 0 }); g.interaction.selected = 0; H.aim(tx, ty, tz); await H.frame(); await H.frame(); await H.press(2); } };
"""
# armor ids: 320 + material*4 + slot  (materials: leather, iron, golden, diamond; slots: helmet, chestplate, leggings, boots)
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=ARGS)
        pg = await (await b.new_context(viewport={"width":760,"height":480})).new_page()
        logs = []
        pg.on("console", lambda m: logs.append(f"{m.type}: {m.text}") if m.type in ("error","warning") else None)
        pg.on("pageerror", lambda e: logs.append(f"PAGEERROR: {e}"))
        await pg.goto(f"http://localhost:{PORT}/"); await pg.wait_for_timeout(600)
        await pg.click("text=New World"); await pg.fill("#menu input[type=text] >> nth=0", "Night"); await pg.fill("#menu input[type=text] >> nth=1", "12345")
        await pg.click("button:has-text('Survival')"); await pg.click("button:has-text('Create')"); await pg.wait_for_timeout(6500)
        await pg.evaluate("() => { const h = window.__hike; h.sh.input.locked = true; document.getElementById('menu').className = ''; h.sh.renderer.domElement.requestPointerLock = () => {}; }")
        await pg.evaluate(HELPERS)
        await pg.evaluate("""() => { const g = H.g(), w = g.world, b = g.player.body; const X = Math.floor(b.x), Y = Math.floor(b.y), Z = Math.floor(b.z); window.O = [X, Y, Z];
          g.mobs.list.length = 0; g.sky.time = 0.75;
          for (let x = X - 12; x <= X + 12; x++) for (let z = Z - 12; z <= Z + 12; z++) { w.setBlock(x, Y - 1, z, 3); for (let y = Y; y <= Y + 9; y++) w.setBlock(x, y, z, 0); }
          b.x = X + 0.5; b.z = Z + 0.5; b.y = Y; b.vy = 0; g.player.yaw = 0; g.player.pitch = -0.1;
          window.__spawn = (k, dx, dz) => g.mobs.spawn(H.type(k), X + dx + 0.5, Y, Z + dz + 0.5); }""")

        # 1 lineup (frozen so they do not attack the camera)
        await pg.evaluate("""() => { window.__hike.sh.input.locked = false; const a = __spawn('shambler', -3, -5), c = __spawn('skitter', 0, -4), d = __spawn('brute', 3, -5); for (const m of [a, c, d]) { m.heading = Math.PI; m.atkCd = 1e9; } }""")
        await pg.wait_for_timeout(4500)
        await pg.screenshot(path="/tmp/s9_creatures.png", timeout=90000)
        await pg.evaluate("() => { window.__hike.sh.input.locked = true; H.g().mobs.list.length = 0; }")

        # 2 a shambler hits for 3 (no armor) and shoves the player away
        await pg.evaluate("""() => { const g = H.g(); g.vitals.health = 20; window.__hitX = null; const old = g.mobs.onHit; g.mobs.onHit = (m) => { if (window.__hitX === null) window.__hitX = g.player.body.x; old(m); }; const m = __spawn('shambler', -9, 0); m.atkCd = 0; }""")
        await pg.wait_for_function("H.g().vitals.health < 20", timeout=90000)
        r = await pg.evaluate("({ hp: H.g().vitals.health, kind: H.g().vitals.lastDamage })")
        await pg.wait_for_function("H.g().player.knock <= 0", timeout=20000)
        shove = await pg.evaluate("H.g().player.body.x - window.__hitX")
        print("2 a shambler chased the player and hit:", r, "| the hit shoved the player", round(shove, 1), "blocks")
        await pg.evaluate("() => { H.g().mobs.list.length = 0; }")

        # 3 equip by right-click (iron chestplate), HUD armor row, damage reduction with a full diamond set
        await pg.evaluate("""() => { const [X,Y,Z] = window.O; const b = H.g().player.body; b.x = X + 0.5; b.z = Z + 0.5; b.y = Y; b.vy = 0; H.g().vitals.reset(); }""")
        await pg.evaluate("(async () => { const [X,Y,Z] = window.O; await H.useOn(325, 1, X + 2.5, Y, Z + 0.5); })()")
        r = await pg.evaluate("({ worn: H.g().inv.armor[1] && H.g().inv.armor[1].id, inHand: H.g().inv.get(0) })")
        print("3 right-click with an iron chestplate puts it on (325 = iron chestplate):", r)
        await pg.evaluate("""() => { const g = H.g(); g.inv.armor = [{ id: 332, n: 1, dmg: 0 }, { id: 333, n: 1, dmg: 0 }, { id: 334, n: 1, dmg: 0 }, { id: 335, n: 1, dmg: 0 }]; }""")  # a full diamond set = 20 points
        await pg.wait_for_timeout(500)
        await pg.screenshot(path="/tmp/s9_hud.png", timeout=90000)
        await pg.evaluate("""() => { const g = H.g(); g.vitals.health = 20; const [X,Y,Z] = window.O; g.player.body.x = X + 0.5; g.player.body.z = Z + 0.5; const m = __spawn('shambler', -5, 0); m.atkCd = 0; }""")
        await pg.wait_for_function("H.g().vitals.health < 20", timeout=90000)
        r = await pg.evaluate("({ hp: Math.round(H.g().vitals.health * 100) / 100, wear: H.g().inv.armor.map(a => a && a.dmg) })")
        print("   with a full diamond set (20 points = 80% off) the same hit costs only", round(20 - r['hp'], 2), "(3 x 0.2 = 0.6) | each piece wore by", r['wear'])
        await pg.evaluate("() => { H.g().mobs.list.length = 0; }")

        # 4 kill a brute with a diamond sword; it drops cloth
        await pg.evaluate("""() => { const g = H.g(), [X,Y,Z] = window.O; g.drops.list.length = 0; g.inv.set(0, { id: 289, n: 1, dmg: 0 }); g.interaction.selected = 0; const m = __spawn('brute', 3, 0); m.atkCd = 1e9; window.__brute = m; }""")
        await pg.evaluate("""(async () => { const g = H.g(), m = window.__brute, inp = window.__hike.sh.input; inp.buttons.add(0); const t0 = performance.now();
          while (m.state !== 'dead' && performance.now() - t0 < 70000) { const b = g.player.body; b.x = m.x - 1.5; b.z = m.z; b.y = m.y; b.vy = 0; H.aim(m.x, m.y + m.h * 0.5, m.z); await H.frame(); } inp.buttons.delete(0); })()""")
        r = await pg.evaluate("({ state: window.__brute.state, drops: H.g().drops.list.map(d => [d.stack.id, d.stack.n]) })")
        print("4 brute (30 hp) killed with a diamond sword:", r, "(316 = tattered cloth, 258 = iron ingot)")

        # 5 daylight dries out a shambler
        await pg.evaluate("""() => { const g = H.g(); g.mobs.list.length = 0; g.sky.time = 0.25; const m = __spawn('shambler', 10, 10); m.timer = 1e9; window.__sh = m; }""")
        await pg.wait_for_timeout(5000)
        mid = await pg.evaluate("window.__sh.hp")
        await pg.wait_for_function("window.__sh.state === 'dead' || !H.g().mobs.list.includes(window.__sh)", timeout=120000)
        print(f"5 in daylight a shambler dries out: hp 20 -> {mid:.1f} after a few seconds, then it dies")

        # 6 natural night spawning
        await pg.evaluate("""() => { const g = H.g(); g.mobs.list.length = 0; g.sky.time = 0.75; }""")
        await pg.wait_for_function("H.g().mobs.list.some(m => m.type.hostile)", timeout=150000)
        r = await pg.evaluate("(() => { const L = H.g().mobs.list.filter(m => m.type.hostile), b = H.g().player.body; return { n: L.length, kinds: [...new Set(L.map(m => m.type.id))], nearest: Math.round(Math.min(...L.map(m => Math.hypot(m.x - b.x, m.z - b.z)))) } })()")
        print("6 at night creatures spawn by themselves:", r)
        await pg.evaluate("() => { H.g().mobs.list.length = 0; H.g().sky.time = 0.25; }")

        # 7 inventory: armor slots + shift-click to wear
        await pg.evaluate("""() => { const g = H.g(); g.inv.armor = [null, null, null, null]; g.inv.set(9, { id: 324, n: 1, dmg: 0 }); g.openInventory('inventory'); window.__hike.sh.input.locked = false; }""")   # 324 = iron helmet
        await pg.wait_for_timeout(300)
        n = await pg.evaluate("document.querySelectorAll(\"#invscreen [data-ref^='armor']\").length")
        await pg.click("[data-ref='inv9']", modifiers=["Shift"])
        print("7 the inventory has", n, "armor slots; shift-clicking an iron helmet wears it:", await pg.evaluate("H.g().inv.armor[0] && H.g().inv.armor[0].id"), "| main slot now:", await pg.evaluate("H.g().inv.get(9)"))
        await pg.screenshot(path="/tmp/s9_inv.png", timeout=90000)
        await pg.evaluate("() => { H.g().screen.close(); window.__hike.sh.input.locked = true; }")

        # 8 death by creature
        await pg.evaluate("""() => { const g = H.g(); g.inv.armor = [null, null, null, null]; g.sky.time = 0.75; g.vitals.health = 2; const [X,Y,Z] = window.O; g.player.body.x = X + 0.5; g.player.body.z = Z + 0.5; const m = __spawn('brute', -2, 0); m.atkCd = 0; }""")
        await pg.wait_for_function("H.g().ui === 'dead'", timeout=90000)
        print("8 a brute killed the player (ui =", await pg.evaluate("H.g().ui"), ", cause =", await pg.evaluate("H.g().vitals.lastDamage"), ")")
        await pg.evaluate("() => { H.g().respawn(); H.g().mobs.list.length = 0; }")

        # 9 save + reload: armor stays, creatures do not
        await pg.evaluate("""() => { const g = H.g(); g.inv.armor[1] = { id: 325, n: 1, dmg: 12 }; __spawn('shambler', 5, 5); __spawn('cow', -4, -4); }""")
        ok = await pg.evaluate("H.g().save()")
        await pg.reload(); await pg.wait_for_timeout(1000)
        await pg.click("button:has-text('Play')"); await pg.wait_for_timeout(7000)
        await pg.evaluate(HELPERS)
        r = await pg.evaluate("({ armor: H.g().inv.armor.map(a => a && [a.id, a.dmg]), hostile: H.g().mobs.list.filter(m => m.type.hostile && Math.hypot(m.x, m.z) < 20).length })")
        print("9 saved:", ok, "| after reload:", r)
        print("ERRORS:", logs[:5])
        await b.close()
asyncio.run(main())
