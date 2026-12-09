# Creative-mode check: palette screen, picking an item into the hotbar, no survival HUD. Usage: python3 scripts/browser/creative.py [port]
import asyncio, sys
from playwright.async_api import async_playwright
PORT = sys.argv[1] if len(sys.argv) > 1 else "4175"
ARGS = ["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--ignore-gpu-blocklist","--no-sandbox"]
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=ARGS)
        pg = await (await b.new_context(viewport={"width":760,"height":520})).new_page()
        errs = []; pg.on("console", lambda m: errs.append(m.text) if m.type == "error" else None); pg.on("pageerror", lambda e: errs.append(str(e)))
        await pg.goto(f"http://localhost:{PORT}/"); await pg.wait_for_timeout(600)
        await pg.click("text=New World"); await pg.fill("#menu input[type=text] >> nth=1", "777")
        await pg.click("button:has-text('Creative')"); await pg.click("button:has-text('Create')"); await pg.wait_for_timeout(6000)
        await pg.evaluate("() => { const h = window.__hike; h.sh.input.locked = true; document.getElementById('menu').className = ''; h.sh.renderer.domElement.requestPointerLock = () => {}; h.game.openInventory('inventory'); h.sh.input.locked = false; }")
        await pg.wait_for_timeout(400)
        n = await pg.evaluate("document.querySelectorAll('#invscreen [data-ref^=pal]').length")
        await pg.click("[data-ref='pal270']")            # wooden pickaxe -> cursor
        await pg.click("[data-ref='inv4']")              # into hotbar slot 5
        await pg.click("[data-ref='pal1']")              # cursor held the swapped-out planks: clicking the palette deletes them
        await pg.click("[data-ref='pal1']", button="right")  # 1 stone
        await pg.click("[data-ref='inv5']")             # swaps with the log
        await pg.screenshot(path="/tmp/s5_creative.png", timeout=90000)
        r = await pg.evaluate("({mode: window.__hike.game.mode, slot4: window.__hike.game.inv.get(4), slot5: window.__hike.game.inv.get(5), hud: getComputedStyle(document.getElementById('hud')).display, palette: " + str(n) + "})")
        print("creative:", r, "errors:", errs[:3])
        await b.close()
asyncio.run(main())
