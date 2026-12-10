# Browser E2E: lighting visuals, torches, chest + furnace through the real UI, persistence.
# Usage: start `npx vite preview --port 4175`, then `python3 scripts/browser/lighting.py [port]`
import asyncio, sys
from playwright.async_api import async_playwright
PORT = sys.argv[1] if len(sys.argv) > 1 else "4175"
ARGS = ["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--ignore-gpu-blocklist","--no-sandbox"]
G = "const g = window.__hike.game; const w = g.world;"
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=ARGS)
        pg = await (await b.new_context(viewport={"width":760,"height":720})).new_page()
        logs = []
        pg.on("console", lambda m: logs.append(f"{m.type}: {m.text}") if m.type in ("error","warning") else None)
        pg.on("pageerror", lambda e: logs.append(f"PAGEERROR: {e}"))
        await pg.goto(f"http://localhost:{PORT}/"); await pg.wait_for_timeout(600)
        await pg.click("text=New World"); await pg.fill("#menu input[type=text] >> nth=1", "12345")
        await pg.click("button:has-text('Creative')"); await pg.click("button:has-text('Create')"); await pg.wait_for_timeout(7000)
        await pg.evaluate("() => { const h = window.__hike; h.sh.input.locked = true; document.getElementById('menu').className = ''; h.sh.renderer.domElement.requestPointerLock = () => {}; h.game.sky.time = 0.25; }")
        await pg.evaluate("() => { const g = window.__hike.game; g.player.pitch = -0.15; g.player.yaw = 0.6; }")
        await pg.wait_for_timeout(2500)
        await pg.screenshot(path="/tmp/s6_day.png", timeout=90000)
        print("1 day screenshot taken; light at player (sky/block):", await pg.evaluate("(() => { " + G + " const b = g.player.body; return [w.light.get(Math.floor(b.x), Math.floor(b.y+1), Math.floor(b.z), true), w.light.get(Math.floor(b.x), Math.floor(b.y+1), Math.floor(b.z), false)] })()"))
        # a sealed stone room around the player, one torch inside
        r = await pg.evaluate("""() => { const g = window.__hike.game, w = g.world, b = g.player.body;
          const X = Math.floor(b.x), Y = Math.floor(b.y), Z = Math.floor(b.z);
          for (let x = X - 4; x <= X + 4; x++) for (let z = Z - 4; z <= Z + 4; z++) for (let y = Y - 1; y <= Y + 4; y++) {
            const edge = Math.abs(x - X) === 4 || Math.abs(z - Z) === 4 || y === Y - 1 || y === Y + 4; w.setBlock(x, y, z, edge ? 1 : 0); }
          window.__room = [X, Y, Z];
          return { room: [X, Y, Z], skyInside: w.light.get(X, Y + 1, Z, true), blkInside: w.light.get(X, Y + 1, Z, false) } }""")
        print("2 sealed room built (should be pitch dark):", r)
        await pg.evaluate("() => { const g = window.__hike.game, w = g.world, [X, Y, Z] = window.__room; g.player.body.x = X + 0.5; g.player.body.z = Z + 0.5; g.player.body.y = Y; g.player.yaw = 0; g.player.pitch = -0.1; }")
        await pg.wait_for_timeout(2500)
        await pg.screenshot(path="/tmp/s6_dark.png", timeout=90000)
        r = await pg.evaluate("""() => { const g = window.__hike.game, w = g.world, [X, Y, Z] = window.__room;
          w.setBlock(X + 2, Y, Z - 3, 42);    // torch on the floor, near the far wall
          return { torch: w.light.get(X + 2, Y, Z - 3, false), nearTorch: w.light.get(X + 1, Y, Z - 3, false), centre: w.light.get(X, Y, Z, false), skyInside: w.light.get(X, Y, Z, true) } }""")
        print("3 torch placed:", r)
        await pg.wait_for_timeout(3500)
        await pg.screenshot(path="/tmp/s6_torch.png", timeout=90000)
        # a wall torch on the stone wall via the placement mapping, and breaking the wall pops it
        r = await pg.evaluate("""() => { const g = window.__hike.game, w = g.world, [X, Y, Z] = window.__room; const popped = []; const old = w.onPop; w.onPop = (id) => { popped.push(id); };
          w.setBlock(X + 3, Y + 1, Z, 43);   // torch_px: support is the wall block at X+4
          const placed = w.getBlock(X + 3, Y + 1, Z); w.setBlock(X + 4, Y + 1, Z, 0);
          return { placed, after: w.getBlock(X + 3, Y + 1, Z), popped } }""")
        print("4 wall torch placed, then popped when its wall was removed:", r)
        await pg.evaluate("() => { const g = window.__hike.game, w = g.world, [X, Y, Z] = window.__room; w.setBlock(X + 4, Y + 1, Z, 1); }")
        # CHEST through the UI
        r = await pg.evaluate("""() => { const g = window.__hike.game, w = g.world, [X, Y, Z] = window.__room;
          w.setBlock(X - 2, Y, Z - 2, 49); w.setBlock(X - 3, Y, Z - 2, 48);
          g.inv.set(0, { id: 2, n: 10, dmg: 0 }); g.inv.set(1, { id: 19, n: 2, dmg: 0 }); g.inv.set(2, { id: 257, n: 1, dmg: 0 });
          g.openContainer('chest', X - 2, Y, Z - 2); window.__hike.sh.input.locked = false; return g.ui }""")
        print("5 chest opened, ui =", r)
        try:
            await pg.click("[data-ref='inv0']", timeout=15000)
        except Exception as e:
            print("   click error:", str(e)[:700])
            print("   dom:", await pg.evaluate("(() => { const el = document.querySelector(\"[data-ref='inv0']\"); if (!el) return 'missing'; const r = el.getBoundingClientRect(); const t = document.elementFromPoint(r.x+5, r.y+5); return [Math.round(r.x), Math.round(r.y), t && t.id, t && t.className, document.getElementById('invscreen').className, window.__hike.game.ui] })()"))
            raise
        await pg.click("[data-ref='ext3']")
        await pg.screenshot(path="/tmp/s6_chest.png", timeout=90000)
        await pg.evaluate("() => { window.__hike.game.screen.close(); window.__hike.sh.input.locked = true; }")
        r = await pg.evaluate("""() => { const [X,Y,Z] = window.__room; const e = window.__hike.game.world.entities.get(`${X-2},${Y},${Z-2}`); return { slot3: e.slots[3], inv0: window.__hike.game.inv.get(0) } }""")
        print("6 chest kept the dirt:", r)
        # FURNACE through the UI
        await pg.evaluate("() => { const g = window.__hike.game, [X, Y, Z] = window.__room; g.openContainer('furnace', X - 3, Y, Z - 2); window.__hike.sh.input.locked = false; }")
        await pg.click("[data-ref='inv1']"); await pg.click("[data-ref='ext0']")
        await pg.click("[data-ref='inv2']"); await pg.click("[data-ref='ext1']")
        await pg.wait_for_function("(() => { const [X,Y,Z] = window.__room; const w = window.__hike.game.world; return w.getBlock(X-3,Y,Z-2) === 56 })()", timeout=30000)
        print("7 furnace is burning (lit block id 56); block light next to it:", await pg.evaluate("(() => { const [X,Y,Z] = window.__room; return window.__hike.game.world.light.get(X-3, Y+1, Z-2, false) })()"))
        await pg.screenshot(path="/tmp/s6_furnace.png", timeout=90000)
        await pg.wait_for_function("(() => { const [X,Y,Z] = window.__room; const e = window.__hike.game.world.entities.get(`${X-3},${Y},${Z-2}`); return e.slots[2] && e.slots[2].id === 258 })()", timeout=120000)
        await pg.click("[data-ref='ext2']"); await pg.click("[data-ref='inv3']")
        print("8 smelted + took the ingot into the inventory:", await pg.evaluate("window.__hike.game.inv.get(3)"))
        await pg.evaluate("() => { window.__hike.game.screen.close(); window.__hike.sh.input.locked = true; }")
        # persistence
        ok = await pg.evaluate("window.__hike.game.save()")
        await pg.reload(); await pg.wait_for_timeout(1000)
        await pg.click("button:has-text('Play')"); await pg.wait_for_timeout(6500)
        r = await pg.evaluate("""() => { const g = window.__hike.game; const [X,Y,Z] = window.__room || [0,0,0]; return { ents: g.world.entities.size, mode: g.mode } }""")
        print("9 saved:", ok, "| after reload entities:", r)
        print("ERRORS:", logs[:5])
        await b.close()
asyncio.run(main())
