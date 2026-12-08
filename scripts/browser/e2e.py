import asyncio, json
from playwright.async_api import async_playwright
ARGS=["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--ignore-gpu-blocklist","--no-sandbox"]
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=ARGS)
        ctx = await b.new_context(viewport={"width":700,"height":420}, accept_downloads=True)
        pg = await ctx.new_page()
        logs=[]
        pg.on("console", lambda m: logs.append(f"{m.type}: {m.text}") if m.type in ("error","warning") else None)
        pg.on("pageerror", lambda e: logs.append(f"PAGEERROR: {e}"))
        await pg.goto("http://localhost:4173/"); await pg.wait_for_timeout(600)
        await pg.click("text=New World")
        await pg.fill("#menu input[type=text] >> nth=0", "Persist Test")
        await pg.fill("#menu input[type=text] >> nth=1", "777")
        await pg.click("button:has-text('Create')")
        await pg.wait_for_timeout(6000)
        r = await pg.evaluate("""async () => {
          const g = window.__hike.game; const w = g.world;
          w.setBlock(5, 110, 5, 7); w.setBlock(6, 110, 5, 21);   // planks + diamond ore floating in the sky
          g.player.body.x = 123.5; g.player.body.z = -45.5; g.player.yaw = 1.25; g.player.flying = true;
          const ok = await g.save();
          return { ok, planks: w.getBlock(5,110,5) };
        }""")
        print("1 edit+save:", r)
        await pg.reload(); await pg.wait_for_timeout(1200)
        print("2 menu after reload:", repr((await pg.inner_text('#menu'))[:110]))
        await pg.click("button:has-text('Play')")
        await pg.wait_for_timeout(6000)
        r = await pg.evaluate("""() => { const g = window.__hike.game; const w = g.world; const b = g.player.body;
          return { planks: w.getBlock(5,110,5), diamond: w.getBlock(6,110,5), x: b.x, z: b.z, yaw: g.player.yaw, flying: g.player.flying, seedOK: w.seed } }""")
        print("3 after reload+play:", r)
        # export current from pause menu
        async with pg.expect_download() as dl:
            await pg.click("button:has-text('Export World')")
        d = await dl.value
        path = "/tmp/exported.hikesave"; await d.save_as(path)
        txt = open(path).read(); j = json.loads(txt)
        print("4 export file:", d.suggested_filename, len(txt), "bytes; chunks:", len(j["chunks"]), "format:", j["format"])
        # quit to menu, import, delete original
        await pg.wait_for_timeout(800)
        await pg.click("button:has-text('Save & Quit')")
        await pg.wait_for_timeout(1000)
        print("5 back at menu:", repr((await pg.inner_text('#menu'))[:90]), "| ingame class:", repr(await pg.evaluate("document.body.className")))
        await pg.set_input_files("input[type=file]", path)
        await pg.wait_for_timeout(1200)
        print("6 after import:", repr((await pg.inner_text('#menu'))[:200]))
        # bad import
        open("/tmp/bad.hikesave","w").write("{not json")
        await pg.set_input_files("input[type=file]", "/tmp/bad.hikesave"); await pg.wait_for_timeout(800)
        print("7 bad import msg:", repr((await pg.inner_text('#menu .msg'))[:80]))
        # delete flow
        await pg.click("button:has-text('Delete') >> nth=0"); await pg.click("button:has-text('Really delete?') >> nth=0"); await pg.wait_for_timeout(800)
        print("8 after delete:", repr((await pg.inner_text('#menu'))[:140]))
        print("ERRORS:", logs[:6])
        await b.close()
asyncio.run(main())
