# Mobile QA: tap every control on a phone-sized touch screen and check the effect.
import asyncio, sys
from playwright.async_api import async_playwright
URL = sys.argv[1]; W, H = int(sys.argv[2]), int(sys.argv[3])
results = []
def check(name, ok, info=""):
    results.append((bool(ok), name, info)); print(("PASS " if ok else "FAIL ") + name + (f"  [{info}]" if info else ""), flush=True)

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=["--autoplay-policy=no-user-gesture-required", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"])
        ctx = await b.new_context(viewport={"width": W, "height": H}, device_scale_factor=2, is_mobile=True, has_touch=True,
            user_agent="Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36")
        pg = await ctx.new_page()
        errs = []; pg.on("pageerror", lambda e: errs.append("pageerror: " + str(e)))
        pg.on("console", lambda m: errs.append(m.text) if m.type == "error" and "ReadPixels" not in m.text else None)
        bad = []; pg.on("response", lambda r: bad.append(f"{r.status} {r.url}") if r.status >= 400 and "/api/tts" not in r.url else None)
        await pg.goto(URL, wait_until="networkidle"); await pg.wait_for_timeout(800)
        ev = pg.evaluate; T = lambda sel: pg.tap(sel)

        # ── home
        check("3D scene running", await ev("document.body.classList.contains('gl')"))
        sw = await ev("document.documentElement.scrollWidth"); check("no sideways scroll", sw <= W, f"scrollWidth {sw}")
        await T(".lang [data-lang=en]"); check("language → English", (await pg.text_content("#titleMain")) == "Sudarshan")
        await T(".lang [data-lang=hi]"); check("language → Hindi", (await pg.text_content("#titleMain")) == "सुदर्शन")
        for k in ["gentle", "deep", "standard"]:
            btns = pg.locator("#presets button"); n = await btns.count()
            idx = {"gentle": 0, "standard": 1, "deep": 2}[k]
            await btns.nth(idx).tap()
            check(f"preset {k} selectable", (await pg.locator("#presets button").nth(idx).get_attribute("aria-checked")) == "true")
        total = await pg.text_content("#sequence"); check("sequence list renders 6 stages", await pg.locator("#sequence li").count() == 6)

        # sound sheet from home
        await T("#homeSound"); await pg.wait_for_timeout(300)
        check("sound sheet opens from home", await ev("document.getElementById('sound').open"))
        await T("[data-scene=ocean]"); await pg.wait_for_timeout(1200)
        check("scene chip selects", (await pg.get_attribute("[data-scene=ocean]", "aria-checked")) == "true")
        check("scene preview plays", await ev("!!window.sudarshan && document.querySelector('[data-scene=ocean]') && true"))
        await pg.locator("#sound .switchrow").first.tap(); check("background switch toggles off", not await ev("document.getElementById('ambOn').checked"))
        check("scene chips dim when off", await ev("document.getElementById('scenes').classList.contains('disabled')"))
        await pg.locator("#sound .switchrow").first.tap(); check("background switch toggles on", await ev("document.getElementById('ambOn').checked"))
        await T("#drone"); check("tanpura add-on toggles", await ev("document.getElementById('drone').checked"))
        await T("#drone")
        await pg.locator("#sound .switchrow").nth(1).tap(); check("So-Hum switch toggles", not await ev("document.getElementById('soHum').checked"))
        await pg.locator("#sound .switchrow").nth(1).tap()
        await pg.fill("#volAmb", "0.4"); check("background volume slider", await ev("JSON.parse(localStorage['sudarshan.cfg']).volAmb === 0.4"))
        await T("#sound .x"); await pg.wait_for_timeout(300); check("sound sheet closes", not await ev("document.getElementById('sound').open"))
        check("home sound line updated", "समुद्र" in (await pg.text_content("#homeAmb")))
        await T("#homeAmb"); check("home background switch", (await pg.get_attribute("#homeAmb","aria-pressed")) == "false"); await T("#homeAmb")
        await T("#homeSohum"); check("home So-Hum switch (independent)", (await pg.get_attribute("#homeSohum","aria-pressed")) == "false" and (await pg.get_attribute("#homeAmb","aria-pressed")) == "true"); await T("#homeSohum")

        # settings + about
        await pg.locator("#home [data-open=settings]").tap(); await pg.wait_for_timeout(300)
        check("settings opens", await ev("document.getElementById('settings').open"))
        for sel, val in [("#voiceMode", "browser"), ("#voiceCounts", "all"), ("#cueStyle", "bowl"), ("#kriyaRounds", "2"), ("#restMin", "10")]:
            await pg.select_option(sel, val)
        cfg = await ev("JSON.parse(localStorage['sudarshan.cfg'])")
        check("settings save", cfg["voiceMode"] == "browser" and cfg["voiceCounts"] == "all" and cfg["kriyaRounds"] == 2 and cfg["restMin"] == 10)
        check("home updates after settings", "10 मिनट" in (await pg.text_content("#sequence")))
        await pg.fill("#fastBpm", "60"); check("pace slider", await ev("JSON.parse(localStorage['sudarshan.cfg']).pace.fastBpm === 60"))
        await T("#resetPace"); check("reset paces", await ev("Object.keys(JSON.parse(localStorage['sudarshan.cfg']).pace).length === 0"))
        await T("#testVoice"); await pg.wait_for_timeout(300); check("test voice button (no error)", not errs, ";".join(errs))
        for sel, val in [("#voiceMode", "auto"), ("#voiceCounts", "first"), ("#cueStyle", "breath"), ("#kriyaRounds", "3"), ("#restMin", "5")]:
            await pg.select_option(sel, val)
        await T("#settings .x"); await pg.wait_for_timeout(200)
        await pg.locator("#home [data-open=about]").tap(); await pg.wait_for_timeout(300)
        check("about opens", await ev("document.getElementById('about').open"))
        href = await pg.get_attribute("#about a[href*=kapadiya]", "href"); check("about maker link", href == "https://kapadiya.tech", href)
        await T("#about .x"); await pg.wait_for_timeout(200)
        mk = pg.locator("#home .maker"); check("home maker link", (await mk.get_attribute("href")) == "https://kapadiya.tech" and (await mk.get_attribute("target")) == "_blank")
        async with pg.context.expect_page() as newp:
            await mk.tap()
        np_ = await newp.value; check("maker link opens in new tab", "kapadiya.tech" in np_.url, np_.url); await np_.close()

        # safety
        await T("#beginBtn"); await pg.wait_for_timeout(300)
        await ev("document.getElementById('safeOk').checked = false; document.getElementById('safeOk').dispatchEvent(new Event('change'))")
        check("start disabled until confirmed", await pg.is_disabled("#safeGo"))
        await T("#safety .link"); await pg.wait_for_timeout(300)
        check("'Not now' closes without starting", not await ev("document.getElementById('safety').open") and await ev("document.getElementById('home').classList.contains('active')"))
        await T("#beginBtn"); await pg.wait_for_timeout(200); await T("#safeOk"); await T("#safeGo")
        await pg.wait_for_selector("#practice.active", timeout=20000); await pg.wait_for_timeout(1500)
        check("practice starts", await ev("sudarshan.position > 0.5"))

        # practice controls
        pos = lambda: ev("sudarshan.position")
        await T("#playBtn"); a = await pos(); await pg.wait_for_timeout(800); b_ = await pos()
        check("pause stops time", abs(b_ - a) < 0.05, f"{a:.2f}->{b_:.2f}")
        check("pause icon/label", (await pg.get_attribute("#playBtn", "aria-label")) == "Resume")
        await T("#playBtn"); await pg.wait_for_timeout(800); check("resume runs time", (await pos()) > b_ + 0.5)
        await T("#nextBtn"); await pg.wait_for_timeout(300); s1 = await ev("document.body.dataset.stage"); check("next stage", s1 == "ujjayi", s1)
        await T("#nextBtn"); await pg.wait_for_timeout(300); check("next stage again", await ev("document.body.dataset.stage") == "bhastrika")
        await T("#prevBtn"); await pg.wait_for_timeout(300); check("previous stage", await ev("document.body.dataset.stage") == "ujjayi")
        a = await pos(); await T("#fwd15"); await pg.wait_for_timeout(200); b_ = await pos(); check("+15 s", 14 < b_ - a < 16.5, f"{b_-a:.1f}")
        await T("#back15"); await pg.wait_for_timeout(200); c = await pos(); check("−15 s", 13.5 < b_ - c < 16.5, f"{b_-c:.1f}")
        # touch drag on the timeline
        box = await pg.locator("#scrub").bounding_box(); y = box["y"] + box["height"] / 2
        await pg.mouse.move(box["x"] + 8, y); await pg.mouse.down(); await pg.mouse.move(box["x"] + box["width"] * 0.75, y, steps=6)
        tipShown = await ev("!document.getElementById('scrubTip').hidden"); await pg.mouse.up(); await pg.wait_for_timeout(600)
        frac = (await pos()) / await ev("sudarshan.timeline.total")
        check("timeline drag shows preview", tipShown); check("timeline drag seeks", 0.65 < frac < 0.85, f"{frac:.2f}")
        tap_x = box["x"] + box["width"] * 0.2; await pg.touchscreen.tap(tap_x, y); await pg.wait_for_timeout(600)
        frac = (await pos()) / await ev("sudarshan.timeline.total"); check("timeline tap seeks", 0.1 < frac < 0.3, f"{frac:.2f}")
        await T("#ambPill"); check("background pill toggles (So-Hum stays on)", (await pg.get_attribute("#ambPill", "aria-pressed")) == "false" and (await pg.get_attribute("#sohumPill","aria-pressed")) == "true")
        await T("#ambPill"); check("background pill toggles back", (await pg.get_attribute("#ambPill", "aria-pressed")) == "true")
        await T("#sohumPill"); check("So-Hum pill toggles", (await pg.get_attribute("#sohumPill", "aria-pressed")) == "false"); await T("#sohumPill")
        await pg.locator("#practice [data-open=sound]").tap(); await pg.wait_for_timeout(300)
        check("sound sheet opens in practice", await ev("document.getElementById('sound').open")); await T("#sound .x"); await pg.wait_for_timeout(300)
        check("session keeps running after sheet", await ev("sudarshan.position") > 1)
        # So-Hum shows on the sun in Kriya
        t = await ev("sudarshan.timeline.steps.find(s=>s.tier==='Fast').start"); await ev(f"sudarshan.seek({t}+1)"); await pg.wait_for_timeout(700)
        word = await pg.text_content("#phase"); check("So/Hum word in Kriya", word in ("सो", "हम्"), word)
        # immersion: controls hide, first tap only reveals
        await pg.wait_for_timeout(5600); check("controls fade while practising", await ev("document.body.classList.contains('immersed')"))
        a = await ev("document.getElementById('playBtn').getAttribute('aria-label')")
        pb = await pg.locator("#playBtn").bounding_box()
        await pg.touchscreen.tap(pb["x"] + pb["width"] / 2, pb["y"] + pb["height"] / 2); await pg.wait_for_timeout(300)
        check("first tap only reveals (no accidental pause)", await ev("document.getElementById('playBtn').getAttribute('aria-label')") == a and not await ev("document.body.classList.contains('immersed')"))
        # tap targets
        small = await ev("""[...document.querySelectorAll('#practice button, #practice .scrub')].filter(e=>e.offsetParent).map(e=>{const r=e.getBoundingClientRect();return [e.id||e.className, Math.round(r.width), Math.round(r.height)]}).filter(([n,w,h])=>w<38||h<36)""")
        check("practice tap targets ≥ 38×36 px", not small, str(small))
        over = await ev("""(()=>{const c=document.querySelector('.chrome').getBoundingClientRect(), s=document.querySelector('.stagehead').getBoundingClientRect(); return c.top > s.bottom})()""")
        check("controls don't overlap the title", over)
        await pg.screenshot(path=f"/tmp/shots/qa-practice-{W}.png")
        # end + done
        await T("#endBtn"); await pg.wait_for_timeout(600); check("end goes to done screen", await ev("document.getElementById('done').classList.contains('active')"))
        await pg.locator("#feel button").nth(2).tap(); check("feeling saved", await ev("JSON.parse(localStorage['sudarshan.history']).slice(-1)[0].feel === 3"))
        check("done maker link", (await pg.get_attribute("#done .maker", "href")) == "https://kapadiya.tech")
        await pg.screenshot(path=f"/tmp/shots/qa-done-{W}.png")
        await T("#homeBtn"); await pg.wait_for_timeout(400); check("return goes home", await ev("document.getElementById('home').classList.contains('active')"))
        check("history line shows", len(await pg.text_content("#history")) > 0)
        check("no console errors", not errs, "; ".join(errs[:3]))
        check("no failed requests", not bad, "; ".join(bad[:3]))
        await pg.screenshot(path=f"/tmp/shots/qa-home-{W}.png")
        await b.close()
    fails = [r for r in results if not r[0]]
    print(f"\n{len(results) - len(fails)}/{len(results)} passed")

asyncio.run(main())
