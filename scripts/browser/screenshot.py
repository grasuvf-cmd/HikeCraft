import asyncio
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--ignore-gpu-blocklist","--no-sandbox"])
        pg = await b.new_page(viewport={"width":900,"height":540})
        logs=[]
        pg.on("console", lambda m: logs.append(f"{m.type}: {m.text}"))
        pg.on("pageerror", lambda e: logs.append(f"PAGEERROR: {e}"))
        await pg.goto("http://localhost:4173/")
        await pg.wait_for_timeout(800)
        await pg.click("text=New World")
        await pg.fill("#menu input[type=text] >> nth=1", "12345")
        await pg.click("button:has-text('Create')")
        await pg.wait_for_timeout(14000)
        info = await pg.evaluate("""() => {
          const g = window.__hike.game; const sc = g.scene;
          const meshes = sc.children.filter(c => c.isMesh && c.geometry && c.geometry.index);
          let tris = 0; for (const m of meshes) tris += m.geometry.index.count/3;
          const m0 = meshes[0];
          return { children: sc.children.length, meshes: meshes.length, tris,
                   mat: m0 && m0.material.type, matMap: !!(m0 && m0.material.map),
                   bs: m0 && m0.geometry.boundingSphere && [m0.geometry.boundingSphere.center.toArray().map(v=>Math.round(v)), Math.round(m0.geometry.boundingSphere.radius)],
                   cam: g.camera.position.toArray().map(v=>Math.round(v*10)/10), stats: g.chunks.stats, bg: sc.background && sc.background.getHexString() }
        }""")
        print(info)
        await pg.evaluate("document.getElementById('menu').className=''")
        await pg.wait_for_timeout(600)
        await pg.screenshot(path="/tmp/game4.png")
        print("LOGS:", "\n".join(logs[:8]))
        await b.close()
asyncio.run(main())
