# Browser E2E for Session 7: placement of shaped blocks through the real right-click path, doors, ladders, farming,
# live random ticks (leaf decay), metadata persistence across a reload, and a showcase screenshot.
# Usage: start `npx vite preview --port 4175`, then `python3 scripts/browser/shapes.py [port]`
import asyncio, sys, json
from playwright.async_api import async_playwright
PORT = sys.argv[1] if len(sys.argv) > 1 else "4175"
ARGS = ["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--ignore-gpu-blocklist","--no-sandbox"]
HELPERS = """
window.H = {
  g: () => window.__hike.game,
  frame: () => new Promise(r => requestAnimationFrame(r)),
  // look from the player's eye at a world point
  aim(px, py, pz) { const g = H.g(), [ex, ey, ez] = g.player.eye(); const dx = px - ex, dy = py - ey, dz = pz - ez;
    g.player.yaw = Math.atan2(-dx, -dz); g.player.pitch = Math.atan2(dy, Math.hypot(dx, dz)); },
  async press(btn) { const g = H.g(), inp = window.__hike.sh.input;
    while (g.interaction.cooldown > 0) await H.frame();          // let the previous action's cooldown finish first
    inp.buttons.add(btn); const t0 = performance.now();
    while (g.interaction.cooldown <= 0 && performance.now() - t0 < 12000) await H.frame();
    inp.buttons.delete(btn); await H.frame(); },
  // hold `item` (a stack id) and right-click at a point
  async use(id, px, py, pz) { const g = H.g(); g.inv.set(0, { id, n: 5, dmg: 0 }); g.interaction.selected = 0; H.aim(px, py, pz); await H.frame(); await H.frame(); await H.press(2); },
};
"""
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=ARGS)
        pg = await (await b.new_context(viewport={"width":760,"height":520})).new_page()
        logs = []
        pg.on("console", lambda m: logs.append(f"{m.type}: {m.text}") if m.type in ("error","warning") else None)
        pg.on("pageerror", lambda e: logs.append(f"PAGEERROR: {e}"))
        await pg.goto(f"http://localhost:{PORT}/"); await pg.wait_for_timeout(600)
        await pg.click("text=New World"); await pg.fill("#menu input[type=text] >> nth=0", "Shapes"); await pg.fill("#menu input[type=text] >> nth=1", "12345")
        await pg.click("button:has-text('Creative')"); await pg.click("button:has-text('Create')"); await pg.wait_for_timeout(7000)
        await pg.evaluate("() => { const h = window.__hike; h.sh.input.locked = true; document.getElementById('menu').className = ''; h.sh.renderer.domElement.requestPointerLock = () => {}; }")
        await pg.evaluate(HELPERS)
        # a flat grass platform with clear air above, and a stone wall to the east
        r = await pg.evaluate("""() => { const g = H.g(), w = g.world, b = g.player.body; const X = Math.floor(b.x), Y = Math.floor(b.y), Z = Math.floor(b.z);
          for (let x = X - 9; x <= X + 9; x++) for (let z = Z - 9; z <= Z + 9; z++) { w.setBlock(x, Y - 1, z, 3); for (let y = Y; y <= Y + 9; y++) w.setBlock(x, y, z, 0); }
          for (let z = Z - 4; z <= Z + 4; z++) for (let y = Y; y <= Y + 5; y++) w.setBlock(X + 4, y, z, 1);
          b.x = X + 0.5; b.z = Z + 0.5; b.y = Y; b.vy = 0; window.O = [X, Y, Z]; return window.O }""")
        X, Y, Z = r
        print("0 platform ready at", r)

        # 1 stairs: faces the way the player faces (+x)
        await pg.evaluate(f"H.use(61, {X+2.5}, {Y}, {Z+0.5})")
        s = await pg.evaluate(f"({{id: H.g().world.getBlock({X+2},{Y},{Z}), meta: H.g().world.getMeta({X+2},{Y},{Z})}})")
        print("1 stairs placed on the floor facing +x:", s)

        # 2 slab on the floor (bottom half), then a 2nd slab on its top face -> a full block
        await pg.evaluate(f"H.use(59, {X+2.5}, {Y}, {Z+2.5})")
        s1 = await pg.evaluate(f"({{id: H.g().world.getBlock({X+2},{Y},{Z+2}), meta: H.g().world.getMeta({X+2},{Y},{Z+2})}})")
        await pg.evaluate(f"H.use(59, {X+2.5}, {Y+0.5}, {Z+2.5})")
        s2 = await pg.evaluate(f"H.g().world.getBlock({X+2},{Y},{Z+2})")
        print("2 slab (bottom half):", s1, "-> second slab on top makes block id", s2, "(1 = stone)")

        # 3 clicking the UPPER half of a wall's face puts the slab in the top half
        await pg.evaluate(f"H.use(59, {X+4}, {Y+0.8}, {Z+0.5})")
        print("3 slab against a wall, upper half clicked:", await pg.evaluate(f"({{id: H.g().world.getBlock({X+3},{Y},{Z}), meta: H.g().world.getMeta({X+3},{Y},{Z})}})"))

        # 4 door: place, open, close
        await pg.evaluate(f"H.use(300, {X+3.5}, {Y}, {Z-2.5})")
        d = await pg.evaluate(f"({{lo: H.g().world.getBlock({X+3},{Y},{Z-3}), hi: H.g().world.getBlock({X+3},{Y+1},{Z-3}), m: H.g().world.getMeta({X+3},{Y},{Z-3})}})")
        print("4 door placed (67/68 = lower/upper):", d)
        await pg.evaluate(f"(async () => {{ H.aim({X+3.5}, {Y+0.5}, {Z-2.5}); await H.frame(); await H.frame(); await H.press(2); }})()")
        o = await pg.evaluate(f"({{lo: H.g().world.getMeta({X+3},{Y},{Z-3}), hi: H.g().world.getMeta({X+3},{Y+1},{Z-3})}})")
        await pg.evaluate(f"(async () => {{ await H.frame(); await H.frame(); await H.press(2); }})()")
        c = await pg.evaluate(f"({{lo: H.g().world.getMeta({X+3},{Y},{Z-3}), hi: H.g().world.getMeta({X+3},{Y+1},{Z-3})}})")
        print("   right-click toggles BOTH halves: open", o, "-> closed", c)

        # 5 ladder against the wall
        await pg.evaluate(f"H.use(66, {X+4}, {Y+1.5}, {Z+0.5})")
        print("5 ladder on the wall (meta 0 = wall to the +x side):", await pg.evaluate(f"({{id: H.g().world.getBlock({X+3},{Y+1},{Z}), meta: H.g().world.getMeta({X+3},{Y+1},{Z})}})"))
        # build a ladder column and climb it with the real controls
        await pg.evaluate(f"""() => {{ const w = H.g().world; for (let y = {Y}; y <= {Y+5}; y++) w.setBlock({X+3}, y, {Z+3}, 66, 0);
          const b = H.g().player.body; b.x = {X+3.5}; b.z = {Z+3.5}; b.y = {Y}; b.vy = 0; H.g().player.yaw = -Math.PI / 2; const k = window.__hike.sh.input.keys; k.add('KeyW'); k.add('Space'); }}""")
        await pg.wait_for_function(f"H.g().player.body.y > {Y+4}", timeout=60000)
        top = await pg.evaluate("(() => { const k = window.__hike.sh.input.keys; k.delete('KeyW'); k.delete('Space'); return H.g().player.body.y })()")
        await pg.wait_for_timeout(1200)
        held = await pg.evaluate("H.g().player.body.y")
        print(f"6 climbed the ladder to y={top:.1f} (started {Y}); holds position when no key is pressed: {abs(held-top) < 0.3}")
        await pg.evaluate(f"() => {{ const b = H.g().player.body; b.x = {X}+0.5; b.z = {Z}+0.5; b.y = {Y}; b.vy = 0; H.g().player.yaw = -Math.PI / 2; }}")

        # 7 farming: hoe -> farmland, seeds -> wheat, ripe wheat drops wheat + seeds
        await pg.evaluate(f"H.use(290, {X-1.5}, {Y}, {Z+0.5})")
        f = await pg.evaluate(f"H.g().world.getBlock({X-2},{Y-1},{Z})")
        await pg.evaluate(f"H.use(301, {X-1.5}, {Y}, {Z+0.5})")
        wh = await pg.evaluate(f"({{id: H.g().world.getBlock({X-2},{Y},{Z}), meta: H.g().world.getMeta({X-2},{Y},{Z})}})")
        print("7 hoe turned grass into farmland (69):", f, "| seeds planted (70 = wheat, stage 0):", wh)
        await pg.evaluate(f"() => {{ const w = H.g().world; w.setBlock({X-2}, {Y-1}, {Z}, 72); w.setMeta({X-2}, {Y}, {Z}, 7); H.g().inv.set(1, null); }}")
        await pg.evaluate(f"(async () => {{ H.g().inv.set(0, null); H.aim({X-1.5}, {Y+0.4}, {Z+0.5}); await H.frame(); await H.frame(); window.__hike.sh.input.buttons.add(0); const t0 = performance.now(); while (H.g().world.getBlock({X-2},{Y},{Z}) !== 0 && performance.now() - t0 < 20000) await H.frame(); window.__hike.sh.input.buttons.delete(0); }})()")
        print("   ripe wheat broken by hand (creative gives no drops; survival harvesting is checked by harvest.py): block now", await pg.evaluate(f"H.g().world.getBlock({X-2},{Y},{Z})"))

        # 8 leaves placed by the player never decay; sapling stands on grass
        await pg.evaluate(f"H.use(6, {X-1.5}, {Y}, {Z+2.5})")
        await pg.evaluate(f"H.use(71, {X+1.5}, {Y}, {Z+2.5})")
        print("8 player-placed leaves meta (1 = persistent):", await pg.evaluate(f"H.g().world.getMeta({X-2},{Y},{Z+2})"), "| sapling block (71):", await pg.evaluate(f"H.g().world.getBlock({X+1},{Y},{Z+2})"))

        # 9 showcase for the screenshot
        await pg.evaluate(f"""() => {{ const w = H.g().world;
          const row = (z, id) => {{ for (let d = 0; d < 4; d++) w.setBlock({X-6}+d, {Y}, z, id, d); }};
          row({Z-6}, 63); for (let d = 0; d < 4; d++) w.setBlock({X-6}+d, {Y}, {Z-8}, 63, 4 + d);
          for (let i = 0; i < 4; i++) {{ w.setBlock({X-6}+i, {Y}, {Z-4}, 57, i % 2); w.setBlock({X-6}+i, {Y}, {Z-3}, 60, 0); }}
          for (let i = 0; i < 8; i++) {{ w.setBlock({X-8}, {Y-1}, {Z-9}+i, 72); w.setBlock({X-8}, {Y}, {Z-9}+i, 70, i); }}
          for (let i = 0; i < 5; i++) w.setBlock({X+1}+i, {Y}, {Z-6}, 65); w.setBlock({X+1}, {Y}, {Z-7}, 65); w.setBlock({X+3}, {Y}, {Z-7}, 65);
          w.setBlock({X}, {Y}, {Z-6}, 42); w.setBlock({X+6}, {Y}, {Z-6}, 42);
          H.g().player.yaw = 0.35; H.g().player.pitch = -0.28; H.g().player.body.x = {X}+0.5; H.g().player.body.z = {Z-1}+0.5; }}""")
        await pg.wait_for_timeout(3500)
        await pg.screenshot(path="/tmp/s7_showcase.png", timeout=90000)

        # 10 live random ticks: a floating leaf block with no log must start decaying by itself while playing
        n0 = await pg.evaluate(f"""() => {{ const w = H.g().world; let n = 0; for (let x = 0; x < 6; x++) for (let y = 0; y < 6; y++) for (let z = 0; z < 6; z++) {{ w.setBlock({X}+x+1, {Y+3}+y, {Z+6}+z, 6, 0); n++; }} return n }}""")
        await pg.wait_for_function(f"(() => {{ const w = H.g().world; let n = 0; for (let x = 0; x < 6; x++) for (let y = 0; y < 6; y++) for (let z = 0; z < 6; z++) if (w.getBlock({X}+x+1, {Y+3}+y, {Z+6}+z) === 6) n++; return n < 200 }})()", timeout=200000)
        left = await pg.evaluate(f"""(() => {{ const w = H.g().world; let n = 0; for (let x = 0; x < 6; x++) for (let y = 0; y < 6; y++) for (let z = 0; z < 6; z++) if (w.getBlock({X}+x+1, {Y+3}+y, {Z+6}+z) === 6) n++; return n }})()""")
        print(f"10 live random ticks: floating leaves are decaying by themselves ({n0} -> {left})")

        # 11 metadata survives save + reload
        ok = await pg.evaluate("H.g().save()")
        await pg.reload(); await pg.wait_for_timeout(1000)
        await pg.click("button:has-text('Play')"); await pg.wait_for_timeout(7000)
        await pg.evaluate(HELPERS)
        r = await pg.evaluate(f"({{stairs: H.g().world.getMeta({X+2},{Y},{Z}), topSlab: H.g().world.getMeta({X+3},{Y},{Z}), door: H.g().world.getBlock({X+3},{Y},{Z-3}), ladder: H.g().world.getMeta({X+3},{Y+1},{Z}), crop: H.g().world.getBlock({X-8},{Y},{Z-9}+7) + ':' + H.g().world.getMeta({X-8},{Y},{Z-9}+7), leaves: H.g().world.getMeta({X-2},{Y},{Z+2})}})")
        print("11 saved:", ok, "| after reload:", r)
        print("ERRORS:", logs[:5])
        await b.close()
asyncio.run(main())
