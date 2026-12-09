# Browser E2E for survival: mining -> drops -> pickup -> crafting UI -> damage -> death -> respawn -> save/reload.
# Usage: start `npx vite preview --port 4175`, then `python3 scripts/browser/survival.py [port]`
import asyncio, sys
from playwright.async_api import async_playwright
PORT = sys.argv[1] if len(sys.argv) > 1 else "4175"
ARGS = ["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--ignore-gpu-blocklist","--no-sandbox"]
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=ARGS)
        pg = await (await b.new_context(viewport={"width":720,"height":440})).new_page()
        logs = []
        pg.on("console", lambda m: logs.append(f"{m.type}: {m.text}") if m.type in ("error","warning") else None)
        pg.on("pageerror", lambda e: logs.append(f"PAGEERROR: {e}"))
        await pg.goto(f"http://localhost:{PORT}/"); await pg.wait_for_timeout(700)
        await pg.click("text=New World")
        await pg.fill("#menu input[type=text] >> nth=0", "Survival Test")
        await pg.fill("#menu input[type=text] >> nth=1", "12345")
        await pg.click("button:has-text('Survival')")
        await pg.click("button:has-text('Create')")
        await pg.wait_for_timeout(7000)
        # fake pointer lock so the frame loop treats us as playing
        await pg.evaluate("""() => { const h = window.__hike; h.sh.input.locked = true; document.getElementById('menu').className = ''; }""")
        r = await pg.evaluate("""() => { const g = window.__hike.game; const w = g.world;
          g.player.pitch = 0; g.player.yaw = 0; window.__hike.sh.renderer.domElement.requestPointerLock = () => {};
          const [ex,ey,ez] = g.player.eye(); const tx = Math.floor(ex), ty = Math.floor(ey), tz = Math.floor(ez) - 2;
          for (let y = ty - 3; y <= ty + 3; y++) for (let x = tx - 1; x <= tx + 1; x++) w.setBlock(x, y, tz, 0);
          w.setBlock(tx, ty, tz, 5);   // an oak log straight ahead
          return { mode: g.mode, inv: g.inv.serialize().filter(Boolean).length, target: [tx,ty,tz], hp: g.vitals.health } }""")
        print("1 start:", r)
        T = "const g = window.__hike.game; const [ex,ey,ez] = g.player.eye(); const tx = Math.floor(ex), ty = Math.floor(ey), tz = Math.floor(ez) - 2;"
        await pg.evaluate("window.__hike.sh.input.buttons.add(0)")
        await pg.wait_for_timeout(1500)
        mid = await pg.evaluate("(() => { const m = window.__hike.game.interaction.mining; return m ? Math.round(m.progress*100)/100 : null })()")
        print("2 mining progress is accumulating (log by hand needs 3 game-seconds):", mid)
        await pg.wait_for_function("(() => { " + T + " return g.world.getBlock(tx,ty,tz) === 0 })()", timeout=90000)
        await pg.evaluate("window.__hike.sh.input.buttons.delete(0)")
        nd = await pg.evaluate("window.__hike.game.drops.list.length")
        await pg.evaluate("(() => { const g = window.__hike.game; const d = g.drops.list[0]; g.player.body.x = d.x; g.player.body.z = d.z; g.player.body.y = d.y + 0.05; g.player.body.vy = 0; })()")  # walk onto the drop
        await pg.wait_for_function("(() => { const g = window.__hike.game, b = g.player.body, d = g.drops.list[0]; if (d && d.delay <= 0) { b.x = d.x; b.z = d.z; b.y = d.y + 0.05; b.vy = 0; } return g.inv.total(5) >= 1 })()", timeout=40000)
        print("   (a drop entity existed after breaking the block:", nd, ")")
        r = await pg.evaluate("""() => { const g = window.__hike.game; return { logs: g.inv.total(5), drops: g.drops.list.length, inv: JSON.stringify(g.inv.serialize().filter(Boolean)) } }""")
        print("3 mined the log by hand, the drop was picked up:", r)
        # crafting through the real UI
        await pg.evaluate("window.__hike.game.openInventory('inventory'); window.__hike.sh.input.locked = false")   # a real unlock happens here
        await pg.wait_for_timeout(300)
        await pg.screenshot(path="/tmp/s5_inv.png", timeout=90000)
        await pg.click("[data-ref='inv0']")            # pick up the log stack
        await pg.click("[data-ref='craft0']")          # drop it in the 2x2 grid
        out = await pg.inner_text("[data-ref='out'] .cnt")
        print("4 crafting output count (log -> 4 planks):", repr(out))
        await pg.click("[data-ref='out']")             # take planks
        await pg.click("[data-ref='inv1']")            # put them in slot 1
        r = await pg.evaluate("JSON.stringify(window.__hike.game.inv.serialize().filter(Boolean))")
        print("5 inventory after craft:", r)
        # 2 planks -> sticks, 4 planks -> table, via UI (right click splits)
        await pg.click("[data-ref='inv1']")            # pick up 4 planks
        await pg.click("[data-ref='craft0']", button="right")  # 1 plank
        await pg.click("[data-ref='craft2']", button="right")  # 1 plank below -> sticks recipe
        print("6 sticks output:", repr(await pg.inner_text("[data-ref='out'] .cnt")))
        await pg.click("[data-ref='inv1']")            # put the 2 leftover planks back so the cursor is free
        await pg.click("[data-ref='out']"); await pg.click("[data-ref='inv2']")
        await pg.keyboard.press("e")                    # close (returns leftovers)
        await pg.evaluate("window.__hike.sh.input.locked = true")   # ...and the re-lock
        await pg.wait_for_timeout(300)
        r = await pg.evaluate("JSON.stringify(window.__hike.game.inv.serialize().filter(Boolean))")
        print("7 inventory after closing:", r, "| ui:", await pg.evaluate("window.__hike.game.ui"))
        # damage: fall + HUD
        await pg.evaluate("""() => { const g = window.__hike.game, b = g.player.body; g.vitals.health = 20;
          let gy = 127; while (gy > 0 && !g.world.getBlock(Math.floor(b.x), gy, Math.floor(b.z))) gy--;
          
          window.__log = []; const v = g.vitals; const orig = v.update.bind(v);
          v.update = (dt, st) => { window.__log.push([Math.round(st.y*10)/10, st.onGround, st.inLiquid, st.flying, Math.round(dt*1000)]); orig(dt, st); };
          window.__gy = gy; b.y = gy + 1 + 8; b.vy = 0; }""")  # drop from 8 blocks above the ground = 5 damage
        await pg.wait_for_function("window.__hike.game.vitals.health < 20", timeout=20000)
        await pg.wait_for_timeout(500)
        print("8 fall from 8 blocks -> health (expect 15):", await pg.evaluate("window.__hike.game.vitals.health"))
        await pg.screenshot(path="/tmp/s5_hud.png", timeout=90000)
        # eat apple when hungry
        await pg.evaluate("""() => { const g = window.__hike.game; g.vitals.hunger = 10; g.inv.set(8, {id:263,n:2,dmg:0}); g.interaction.selected = 8; window.__hike.sh.input.buttons.add(2); }""")
        await pg.wait_for_function("window.__hike.game.inv.total(263) === 1", timeout=60000)
        await pg.evaluate("window.__hike.sh.input.buttons.delete(2)")
        print("9 ate one apple -> hunger:", await pg.evaluate("window.__hike.game.vitals.hunger"), "(was 10, apple = +4)")
        # wooden pickaxe on stone: much faster than by hand, uses durability, drops cobblestone
        await pg.evaluate("(() => { " + T + " g.world.setBlock(tx, ty, tz, 1); g.inv.set(7, {id:270,n:1,dmg:0}); g.interaction.selected = 7; window.__hike.sh.input.buttons.add(0); })()")
        await pg.wait_for_function("(() => { " + T + " return g.world.getBlock(tx,ty,tz) === 0 })()", timeout=90000)
        await pg.evaluate("window.__hike.sh.input.buttons.delete(0)")
        await pg.evaluate("(() => { const g = window.__hike.game; const d = g.drops.list[0]; if (d) { g.player.body.x = d.x; g.player.body.z = d.z; g.player.body.y = d.y + 0.05; g.player.body.vy = 0; } })()")
        await pg.wait_for_function("(() => { const g = window.__hike.game, b = g.player.body, d = g.drops.list[0]; if (d && d.delay <= 0) { b.x = d.x; b.z = d.z; b.y = d.y + 0.05; b.vy = 0; } return g.inv.total(8) >= 1 })()", timeout=40000)
        print("10 pickaxe: cobblestone =", await pg.evaluate("window.__hike.game.inv.total(8)"), "| pickaxe", await pg.evaluate("JSON.stringify(window.__hike.game.inv.get(7))"))
        # save & reload persistence
        ok = await pg.evaluate("window.__hike.game.save()")
        before = await pg.evaluate("JSON.stringify({inv: window.__hike.game.inv.serialize(), hp: window.__hike.game.vitals.health, hunger: window.__hike.game.vitals.hunger})")
        await pg.reload(); await pg.wait_for_timeout(1000)
        await pg.click("button:has-text('Play')"); await pg.wait_for_timeout(5000)
        after = await pg.evaluate("JSON.stringify({inv: window.__hike.game.inv.serialize(), hp: window.__hike.game.vitals.health, hunger: window.__hike.game.vitals.hunger, mode: window.__hike.game.mode})")
        print("11 saved:", ok, "| persisted identical:", before == after.replace(',"mode":"survival"', ''))
        # death + respawn
        await pg.evaluate("window.__hike.sh.input.locked = true; document.getElementById('menu').className = ''")
        r = await pg.evaluate("""() => { const g = window.__hike.game; const n = g.inv.serialize().filter(Boolean).length; g.vitals.damage(99, 'void', true); return { itemsBefore: n } }""")
        await pg.wait_for_timeout(600)
        r2 = await pg.evaluate("""() => { const g = window.__hike.game; return { ui: g.ui, itemsLeft: g.inv.serialize().filter(Boolean).length, drops: g.drops.list.length, menu: document.getElementById('menu').innerText.slice(0,40) } }""")
        print("12 death:", r, r2)
        await pg.screenshot(path="/tmp/s5_death.png", timeout=90000)
        await pg.click("button:has-text('Respawn')"); await pg.wait_for_timeout(500)
        print("13 respawn:", await pg.evaluate("({hp: window.__hike.game.vitals.health, ui: window.__hike.game.ui, dead: window.__hike.game.vitals.dead})"))
        print("ERRORS:", logs[:6])
        await b.close()
asyncio.run(main())
