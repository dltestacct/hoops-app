"""End-to-end check in a phone-sized browser. Run `npx vite preview --port 4173` first.

Usage: python3 tests/e2e.py [base_url] [screenshot_dir]
"""
import re
import os
import sys
from urllib.parse import urlparse

from playwright.sync_api import expect, sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:4173/"
PLAIN = BASE.split("?")[0]
# The sample A/B workouts load only with ?demo; new users start without them.
if "?" not in BASE:
    BASE += "?demo"
SHOTS = sys.argv[2] if len(sys.argv) > 2 else "shots"
os.makedirs(SHOTS, exist_ok=True)
errors: list[str] = []


def shot(page, name):
    page.screenshot(path=f"{SHOTS}/{name}.png", full_page=False)


def main():
    proxy = os.environ.get("HTTPS_PROXY")
    with sync_playwright() as p:
        browser = p.chromium.launch(
            proxy={"server": proxy, "bypass": "127.0.0.1,localhost"} if proxy else None,
            args=["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"],
        )
        ctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True,
                                  color_scheme="dark", service_workers="block")
        page = ctx.new_page()
        page.on("console", lambda m: m.type == "error" and errors.append(m.text))
        page.on("pageerror", lambda e: errors.append(str(e)))

        # 1. First open: the starting split is loaded.
        page.goto(BASE + "#/today")
        expect(page.get_by_role("link", name="Workouts")).to_be_visible()
        expect(page.get_by_role("button", name="Choose a workout")).to_be_visible()
        expect(page.get_by_role("button", name="Build one now")).to_be_visible()
        shot(page, "01-today")

        # 2. Builder: open Workout A, add Skater Bound, superset it with the exercise above.
        page.get_by_role("link", name="Workouts").click()
        expect(page.locator(".wk-card").first.locator(".session-meta")).to_contain_text("min")
        page.wait_for_timeout(400)
        shot(page, "02a-workouts-list")
        # Swipe a card left: Edit and Delete appear. Delete, then Undo brings it back.
        card = page.locator(".swipe-row", has_text="Workout B: hinge, pull, posterior")
        cb = card.bounding_box()
        page.mouse.move(cb["x"] + cb["width"] * 0.7, cb["y"] + cb["height"] / 2)
        page.mouse.down()
        for k in range(1, 9):
            page.mouse.move(cb["x"] + cb["width"] * 0.7 - k * 25, cb["y"] + cb["height"] / 2)
        page.mouse.up()
        expect(card).to_have_class(re.compile("open"))
        page.wait_for_timeout(300)
        shot(page, "02c-swipe-actions")
        card.get_by_role("button", name="Delete Workout B: hinge, pull, posterior").click()
        expect(page.locator(".wk-card", has_text="Workout B")).to_have_count(0)
        page.locator("#toast").get_by_role("button", name="Undo").click()
        expect(page.locator(".wk-card", has_text="Workout B")).to_have_count(1)
        page.get_by_role("link", name="Workout A: power, push, quad").click()
        expect(page.get_by_role("heading", name="Workout A: power, push, quad")).to_be_visible()
        expect(page.locator(".ex-num").first).to_have_text("1")
        page.wait_for_timeout(400)
        shot(page, "02b-workout-preview")
        page.get_by_role("link", name="Edit", exact=True).click()
        expect(page.get_by_role("textbox", name="Workout name")).to_have_value("Workout A: power, push, quad")
        shot(page, "02-editor")
        page.get_by_role("button", name="Add exercise").click()
        expect(page.get_by_role("button", name="Glutes & hamstrings")).to_be_visible()
        shot(page, "03a-groups")
        page.get_by_role("button", name="Legs", exact=False).first.click()
        expect(page.get_by_text("Easy ·")).to_be_visible()
        page.get_by_role("group", name="Setup").get_by_role("button", name="Home").click()
        expect(page.locator(".pick.missing").first).to_be_visible()
        page.locator(".level-head.lvl-3").scroll_into_view_if_needed()
        shot(page, "03b-legs-home")
        page.get_by_role("button", name="Hard", exact=True).click()
        shot(page, "03c-legs-hard")
        page.get_by_role("group", name="Setup").get_by_role("button", name="Gym").click()
        page.get_by_role("button", name="All", exact=True).click()
        # Cart: three exercises from two groups, then review with a goal.
        # Preview: tap the row to see the rep in 3D and similar exercises, then add from there.
        page.get_by_role("button", name="Barbell Squat", exact=True).click()
        expect(page.get_by_text("Similar exercises")).to_be_visible()
        page.wait_for_function("!document.querySelector('.preview-demo').classList.contains('loading')", timeout=60000)
        page.wait_for_timeout(1200)
        shot(page, "03g-preview")
        page.get_by_text("Similar exercises").scroll_into_view_if_needed()
        page.wait_for_timeout(500)
        shot(page, "03h-preview-similar")
        page.get_by_role("button", name="Add to cart", exact=True).click()
        expect(page.get_by_role("button", name="In cart · remove")).to_be_visible()
        page.get_by_role("button", name="Back to the list").click()
        page.get_by_role("button", name="Add Dumbbell Goblet Squat to cart").click()
        expect(page.get_by_text("in cart · Review")).to_be_visible()
        shot(page, "03d-cart-bar")
        page.get_by_role("button", name="All muscle groups").click()
        page.get_by_role("button", name="Jumps & speed", exact=False).first.click()
        page.get_by_role("button", name="Add Box Jump to cart").click()
        page.get_by_role("button", name="in cart · Review").click()
        expect(page.get_by_text("Your cart · 3")).to_be_visible()
        # Recommended order puts the jump first.
        expect(page.locator(".cart-row").first).to_contain_text("Box Jump")
        expect(page.locator(".cart-row", has_text="Barbell Squat")).to_contain_text("4 x 5 · 3 min rest")
        shot(page, "03e-review-strength")
        page.get_by_role("button", name="Muscle", exact=False).first.click()
        expect(page.locator(".cart-row", has_text="Barbell Squat")).to_contain_text("4 x 6-10")
        shot(page, "03f-review-muscle")
        page.locator(".cart-list").get_by_role("button", name="Remove Dumbbell Goblet Squat", exact=True).click()
        page.locator(".cart-list").get_by_role("button", name="Remove Barbell Squat", exact=True).click()
        page.locator(".cart-list").get_by_role("button", name="Remove Box Jump", exact=True).click()
        page.get_by_role("button", name="Keep browsing").click()
        page.get_by_role("searchbox", name="Search exercises").fill("skater")
        shot(page, "03-picker")
        page.get_by_role("button", name="Add Skater Bound to cart").click()
        page.get_by_role("button", name="in cart · Review").click()
        page.get_by_role("button", name="Add 1 to workout").click()
        skater = page.locator("button.ex-line", has_text="Skater Bound")
        expect(skater).to_be_visible()
        # Tap the line: a sheet with steppers, rest chips and pairing. The keyboard stays down.
        skater.click()
        expect(page.get_by_role("dialog", name="Skater Bound")).to_be_visible()
        page.get_by_role("button", name="More sets").click()
        page.get_by_role("button", name="60s", exact=True).click()
        shot(page, "04a-edit-sheet")
        page.get_by_role("button", name="Back to back with the one above").click()
        page.get_by_role("button", name="Done", exact=True).click()
        expect(page.locator(".ex-pair").last).to_contain_text("Skater Bound")
        page.locator(".ex-pair").last.scroll_into_view_if_needed()
        shot(page, "04-superset")
        # Undo that superset: take Skater Bound back out, then remove it, with Undo on offer.
        skater.click()
        page.get_by_role("button", name="Back to back with the one above").click()
        page.get_by_role("button", name="Done", exact=True).click()
        expect(page.locator(".ex-pair", has_text="Skater Bound")).to_have_count(0)
        skater.click()
        page.get_by_role("button", name="Remove", exact=True).click()
        expect(page.locator("#toast")).to_contain_text("Removed Skater Bound")
        expect(skater).to_have_count(0)

        # 3. A custom exercise.
        page.get_by_role("button", name="Add exercise").click()
        page.get_by_role("searchbox", name="Search exercises").fill("defensive slides")
        page.get_by_role("button", name="Make your own exercise").click()
        page.get_by_role("textbox", name="Coaching cues").fill("Stay low, push off the trail leg, don't cross the feet.")
        page.get_by_role("button", name="Add exercise", exact=True).last.click()
        page.get_by_role("button", name="in cart · Review").click()
        page.get_by_role("button", name="Add 1 to workout").click()
        expect(page.locator("button.ex-line", has_text="defensive slides")).to_be_visible()

        # 4. Run Workout B: log the first set, rest, skip. The editor and preview hide the tab bar; Back twice.
        page.get_by_role("link", name="Back").click()
        expect(page.locator(".ex-line", has_text="defensive slides")).to_be_visible()
        page.get_by_role("link", name="Back").click()
        page.get_by_role("link", name="Today").click()
        page.get_by_role("button", name="Choose a workout").click()
        page.get_by_role("button", name="Start Workout B: hinge, pull, posterior").click()

        # 4a. Check-in: tap the 3D body, then add a sore left heel from the list.
        expect(page.get_by_text("How's your body?", exact=True)).to_be_visible()
        page.wait_for_function("!document.querySelector('.body-pick').classList.contains('loading')", timeout=60000)
        page.wait_for_timeout(1200)
        shot(page, "05a-checkin-body")
        box = page.locator(".body-pick canvas").bounding_box()
        page.mouse.click(box["x"] + box["width"] * 0.45, box["y"] + box["height"] * 0.62)
        page.wait_for_timeout(600)
        shot(page, "05b-checkin-tap")
        tapped = page.locator(".spot-card h3").inner_text() if page.locator(".spot-card").count() else "(no hit)"
        print("tap landed on:", tapped)
        page.get_by_role("button", name="Not this").click() if page.locator(".spot-card").count() else None
        page.get_by_role("button", name="Pick from a list instead").click()
        page.locator(".region-list").get_by_role("button", name="Foot", exact=True).click()
        page.get_by_role("group", name="Side").get_by_role("button", name="Left").click()
        page.get_by_role("button", name="Heel").click()
        shot(page, "05c-checkin-foot")
        page.get_by_role("button", name="Sore", exact=True).click()
        expect(page.get_by_text("Left heel: sore")).to_be_visible()
        page.get_by_role("button", name="Next", exact=True).click()

        # 4b. Today: full session, no hooping.
        page.get_by_role("button", name="Full").click()
        page.get_by_role("button", name="No", exact=False).filter(has_text="Train as planned").click()
        shot(page, "05d-checkin-today")
        page.get_by_role("button", name="Next", exact=True).click()

        # 4c. Equipment: the cable machine is taken, so face pulls swap to bands.
        page.locator(".gear", has_text="Cable").get_by_role("button").first.click()
        expect(page.locator(".swap-card").first).to_contain_text("Band")
        shot(page, "05e-checkin-gear")
        page.locator(".swap-card").first.scroll_into_view_if_needed()
        shot(page, "05f-checkin-swaps")
        page.get_by_role("button", name="See my workout").click()
        expect(page.get_by_text("Banded Ankle Dorsiflexion Mobilization")).to_be_visible()
        shot(page, "05g-checkin-preview")
        page.get_by_text("Banded Ankle Dorsiflexion Mobilization").scroll_into_view_if_needed()
        shot(page, "05h-checkin-preview-2")
        # A sore spot: anything that loads it offers gentler options to pick from.
        gentle = page.get_by_role("button", name="Gentler options")
        expect(gentle.first).to_be_visible()
        gentle.first.scroll_into_view_if_needed()
        gentle.first.click()
        expect(page.get_by_role("dialog")).to_contain_text("Least stress on your left heel first")
        expect(page.get_by_role("dialog")).to_contain_text("low stress")
        shot(page, "05i-gentler-options")
        page.get_by_role("dialog").locator(".sheet-actions button").first.click()
        expect(page.locator("#toast")).to_contain_text("Swapped for")
        expect(page.get_by_role("button", name="Change").first).to_be_visible()
        page.get_by_role("button", name="Start workout").click()
        expect(page.locator(".hold-area .btn.primary")).to_be_visible()
        page.wait_for_function("!document.querySelector('.demo').classList.contains('loading')", timeout=60000)
        page.wait_for_timeout(1500)
        shot(page, "05-player")
        first = page.get_by_role("button", name="Log without the timer")
        (first if first.count() else page.get_by_role("button", name="Log set")).click()
        expect(page.get_by_text("Rest", exact=True)).to_be_visible()
        shot(page, "06-rest")
        page.get_by_role("button", name="Skip rest").click()
        expect(page.get_by_text("Set 1 of 2")).to_be_visible()  # dead hang, 2 sets
        # Timed set: Start runs a get-ready count, then the hold. Stop early logs what you held.
        page.get_by_role("button", name=re.compile(r"^Start \d+s$")).click()
        expect(page.locator(".hold-phase")).to_have_text("Get ready")
        page.wait_for_timeout(4200)
        expect(page.locator(".hold-phase")).to_have_text("Hold")
        shot(page, "06b-hold-timer")
        page.get_by_role("button", name="Stop", exact=True).click()
        expect(page.locator(".hold-done")).to_contain_text("Stopped at")
        expect(page.get_by_role("button", name="Log set")).to_be_visible()
        page.get_by_role("button", name="Run it again").click()
        page.get_by_role("button", name="Cancel", exact=True).click()
        expect(page.get_by_role("button", name=re.compile(r"^Start \d+s$"))).to_be_visible()

        # 5. Leave mid-workout and come back: logged sets survive, and it resumes at the right set.
        page.goto(BASE)
        page.reload()
        expect(page.get_by_text("Set 1 of 2")).to_be_visible()
        expect(page.get_by_text("1 of", exact=False).first).to_be_visible()

        # Log the leg press with a weight, to check history.
        for _ in range(24):
            if page.locator(".now h2").inner_text() == "Machine Horizontal Leg Press":
                break
            page.get_by_role("button", name="Skip").click()
        weight = page.get_by_role("textbox", name="Weight in lb")
        weight.fill("200")
        page.get_by_role("button", name="Weight plus 5").click()
        expect(weight).to_have_value("205")
        page.get_by_role("button", name="Log set").click()
        shot(page, "07-superset-next")

        # 6. End the workout and see it in history.
        page.get_by_role("button", name="End workout").click()
        page.get_by_role("button", name="Save and finish").click()
        expect(page.get_by_text("205 lb x 6 reps")).to_be_visible()
        # The first finished workout earns a badge, shown once right here.
        expect(page.locator(".new-badges")).to_contain_text("First workout")
        shot(page, "07b-new-badge")
        # Gym workout: add recovery. Sauna timed, cold plunge typed in; calories estimate on the summary.
        page.get_by_role("link", name="Add recovery").click()
        page.get_by_role("button", name="Sauna").click()
        expect(page.locator(".preset-btn")).to_have_count(3)
        shot(page, "07c-recovery-presets")
        page.get_by_role("button", name="15 min").click()
        page.get_by_role("button", name="Cold plunge").click()
        page.get_by_role("textbox", name="Custom minutes for Cold plunge").fill("4")
        page.get_by_role("button", name="Save", exact=True).click()
        expect(page.locator(".rounds li")).to_have_count(2)
        shot(page, "07d-recovery-rounds")
        page.get_by_role("link", name="Done").click()
        expect(page.locator(".recovery-card")).to_contain_text("Sauna 15 min → Cold plunge 4 min")
        expect(page.locator(".recovery-card")).to_contain_text("body weight in Settings")
        shot(page, "07e-summary-calories")
        # Calendar tab: today has a mark, the day's workouts list below; log a pickup run; All sessions still there.
        page.get_by_role("link", name="Calendar", exact=True).click()
        expect(page.locator(".cal-day.today .mk-done")).to_be_visible()
        expect(page.locator(".cal-details")).to_contain_text("Workout B")
        shot(page, "08a-calendar")
        page.get_by_role("button", name="Log pickup or a game").click()
        page.get_by_role("textbox", name="Minutes (optional)").fill("90")
        page.get_by_role("button", name="Log it").click()
        expect(page.locator(".cal-day.today .mk-pickup")).to_be_visible()
        expect(page.locator(".cal-details")).to_contain_text("90 min")
        page.get_by_role("link", name="All sessions").click()
        expect(page.get_by_text("Best 205 lb")).to_be_visible()
        shot(page, "08-history")

        # 6b. The Home dashboard: strength, consistency, and a body weight goal.
        page.get_by_role("link", name="Today").click()
        expect(page.get_by_text("Your week")).to_be_visible()
        expect(page.locator(".widget-card", has_text="Progression")).to_contain_text("Machine Horizontal Leg Press")
        shot(page, "08a-home-cards")
        page.locator(".widget-card", has_text="Progression").scroll_into_view_if_needed()
        page.wait_for_timeout(400)
        shot(page, "08a2-home-progression")
        page.locator(".widget-card", has_text="Muscles this week").scroll_into_view_if_needed()
        page.wait_for_timeout(400)
        shot(page, "08a3-home-muscles")
        bench = page.locator(".widget-card", has_text="Benchmarks")
        bench.locator(".bench-row").filter(has=page.get_by_text("Body weight", exact=True)).click()
        page.get_by_role("textbox", name="Today's body weight in lb").fill("195")
        page.get_by_role("textbox", name="Target in lb").fill("185")
        page.get_by_role("button", name="Save", exact=True).click()
        expect(bench.locator(".bench-row").filter(has=page.get_by_text("Body weight", exact=True))).to_contain_text("195 lb")
        expect(bench.locator(".bench-row").filter(has=page.get_by_text("Body weight", exact=True))).to_contain_text("Target 185 lb")
        bench.locator(".bench-row").filter(has=page.get_by_text("Standing vertical", exact=True)).click()
        page.get_by_role("textbox", name="Today's standing vertical in in").fill("26")
        page.get_by_role("button", name="Save", exact=True).click()
        expect(bench.locator(".bench-row").filter(has=page.get_by_text("Standing vertical", exact=True))).to_contain_text("26 in")
        badges_card = page.locator(".widget-card", has_text="Badges")
        expect(badges_card).to_contain_text("Next up")
        expect(badges_card.locator(".medal-row .medal")).not_to_have_count(0)
        bench.scroll_into_view_if_needed()
        page.wait_for_timeout(400)
        shot(page, "08c-dashboard-goals")
        badges_card.scroll_into_view_if_needed()
        page.wait_for_timeout(400)
        shot(page, "08c2-badges-card")

        # 6a. Programs: start Hooper Athlete at 6 weeks, lifting Sun/Wed/Fri with a Tuesday game.
        page.get_by_role("button", name="Choose a workout").click()
        shot(page, "08e-choose")
        page.get_by_role("link", name="Hooper Athlete", exact=False).click()
        page.get_by_role("slider", name="Weeks").fill("6")
        expect(page.get_by_text("6 weeks", exact=True)).to_be_visible()
        shot(page, "08f-program-setup")
        # The workouts list: Week 1 is open; tap a workout for its preview.
        page.locator(".week[open] .session-row").nth(1).scroll_into_view_if_needed()
        shot(page, "08f2-program-weeks")
        page.locator(".week[open] .session-row").nth(1).click()
        expect(page.get_by_role("heading", name="Warm-up")).to_be_visible()
        expect(page.get_by_role("heading", name="Cool-down")).to_be_visible()
        page.wait_for_timeout(500)
        shot(page, "08f3-workout-preview")
        page.get_by_role("link", name="Back").click()
        page.get_by_role("slider", name="Weeks").fill("6")
        page.get_by_role("button", name="Start Hooper Athlete").click()
        expect(page.locator(".program-card")).to_contain_text("0 of 18 workouts done")
        page.locator(".program-card").scroll_into_view_if_needed()
        shot(page, "08g-home-program")
        page.locator(".carousel").evaluate("el => el.scrollTo({left: el.firstElementChild.offsetWidth + 12})")
        page.wait_for_timeout(500)
        page.evaluate("window.scrollTo(0, 0)")
        shot(page, "08h-home-program-ring")

        # Calendar with a program: upcoming sessions are planned; move one to another day.
        page.get_by_role("link", name="Calendar", exact=True).click()
        expect(page.locator(".cal-day .mk-planned").first).to_be_visible()
        page.locator(".cal-day:has(.mk-planned)").first.click()
        expect(page.locator(".cal-details")).to_contain_text("Week 1")
        expect(page.get_by_role("button", name="Add to Apple Calendar")).to_be_visible()
        shot(page, "08i-calendar-program")
        page.locator(".cal-details").get_by_role("button", name="Move").first.click()
        page.get_by_role("dialog").locator("input[type=date]").fill(page.evaluate("(() => { const d = new Date(); d.setDate(d.getDate() + 20); return d.toISOString().slice(0, 10) })()"))
        page.get_by_role("button", name="Move it").click()
        expect(page.locator("#toast")).to_contain_text("Moved to")
        expect(page.locator(".cal-day.selected .mk-planned")).to_be_visible()
        page.get_by_role("link", name="Today").click()

        # 6c. Next time, the player targets the leg press from last time (205 x 6 on one set: repeat, not up).
        page.get_by_role("button", name="Choose a workout").click()
        page.get_by_role("button", name="Start Workout B: hinge, pull, posterior").click()
        # Last time's sore heel comes back as a one-tap reminder.
        page.wait_for_timeout(800)
        expect(page.locator(".recall")).to_contain_text("Left heel (sore)")
        shot(page, "05j-checkin-recall")
        page.get_by_role("button", name="Feels better").click()
        page.get_by_role("button", name="Feeling good. Next").click()
        page.get_by_role("button", name="Next", exact=True).click()
        page.get_by_role("button", name="See my workout").click()
        page.get_by_role("button", name="Start workout").click()
        for _ in range(30):
            if page.locator(".now h2").inner_text() == "Machine Horizontal Leg Press":
                break
            page.get_by_role("button", name="Skip").click()
        expect(page.locator(".today-target")).to_be_visible()
        expect(page.get_by_role("textbox", name="Weight in lb")).to_have_value("205")
        shot(page, "08d-player-target")
        page.get_by_role("button", name="End workout").click()
        page.get_by_role("button", name="Discard this workout").click()
        expect(page.get_by_role("button", name="Build one now")).to_be_visible()

        # 7. Exercise detail with a mistake shown on the body.
        page.goto(BASE + "#/exercise/barbell-squat")
        page.wait_for_function("!document.querySelector('.demo').classList.contains('loading')", timeout=60000)
        page.get_by_role("button", name="Knees cave in").click()
        page.wait_for_timeout(1800)
        shot(page, "09-exercise")

        # 8. Settings and backup round trip.
        page.get_by_role("link", name="Settings").click()
        with page.expect_download() as dl:
            page.get_by_role("button", name="Download backup").click()
        path = dl.value.path()
        text = open(path).read()
        assert '"app": "hoops"' in text and "205" in text, "backup is missing data"
        shot(page, "10-settings")

        # 9. Desktop: restore the same backup in a 1440 x 900 window and check the wide layout.
        desk = browser.new_context(viewport={"width": 1440, "height": 900}, device_scale_factor=1, color_scheme="dark", service_workers="block")
        dp = desk.new_page()
        # A brand-new user: neutral setups, no workouts, and one clear way to start.
        dp.goto(PLAIN + "#/today")
        expect(dp.get_by_role("heading", name="Start with a program")).to_be_visible()
        dp.screenshot(path=f"{SHOTS}/d0-first-run.png")
        dp.goto(PLAIN + "#/settings")
        expect(dp.get_by_text("Gym (last used)")).to_be_visible()
        expect(dp.get_by_text("Life Time")).to_have_count(0)
        dp.goto(BASE + "#/settings")
        dp.locator("#restore-file").set_input_files(path)
        dp.get_by_role("button", name="Restore", exact=True).click()
        dp.wait_for_timeout(800)
        def fits(where):
            over = dp.evaluate("document.documentElement.scrollWidth - innerWidth")
            assert over <= 1, f"{where}: page is {over}px wider than the window"
        for hash_, name in [("#/today", "d1-home"), ("#/choose", "d2-choose"), ("#/program/hooper-athlete", "d3-program"), ("#/workouts", "d7-workouts"), ("#/workout/w-seed-a", "d8-workout-preview"), ("#/edit/w-seed-a", "d9-editor")]:
            dp.goto(BASE + hash_)
            dp.wait_for_timeout(700)
            fits(name)
            dp.screenshot(path=f"{SHOTS}/{name}.png")
        dp.goto(BASE + "#/today")
        expect(dp.locator(".tabs .brand")).to_be_visible()
        dp.get_by_role("button", name="Build one now").click()
        dp.get_by_role("button", name="Legs", exact=False).first.click()
        dp.wait_for_timeout(500)
        fits("browser")
        dp.screenshot(path=f"{SHOTS}/d4-browser.png")
        dp.get_by_role("button", name="Close").click()
        dp.get_by_role("button", name="Choose a workout").click()
        dp.get_by_role("button", name="Start Workout B: hinge, pull, posterior").click()
        dp.wait_for_selector(".body-pick", timeout=30000)
        dp.wait_for_function("!document.querySelector('.body-pick').classList.contains('loading')", timeout=60000)
        dp.wait_for_timeout(800)
        fits("check-in")
        dp.screenshot(path=f"{SHOTS}/d5-checkin.png")
        dp.get_by_role("button", name="Feeling good. Next").click()
        dp.get_by_role("button", name="Next", exact=True).click()
        dp.get_by_role("button", name="See my workout").click()
        dp.get_by_role("button", name="Start workout").click()
        dp.wait_for_function("document.querySelector('.play-body .demo') && !document.querySelector('.play-body .demo').classList.contains('loading')", timeout=60000)
        dp.wait_for_timeout(1500)
        fits("player")
        box = dp.locator(".play-body .demo").bounding_box()
        panel = dp.locator(".play-panel").bounding_box()
        assert panel["x"] > box["x"] + box["width"] - 1, "player panel should sit beside the demo on desktop"
        dp.screenshot(path=f"{SHOTS}/d6-player.png")
        desk.close()

        # 8. Projections with six weeks of history: squats climbing, a steady cut, two jump tests, reach set.
        proj = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True,
                                   color_scheme="dark", service_workers="block")
        pp = proj.new_page()
        pp.on("pageerror", lambda e: errors.append(str(e)))
        pp.goto(BASE + "#/today")
        expect(pp.get_by_text("Your week")).to_be_visible()
        pp.evaluate("""async () => {
          const DAY = 864e5, now = Date.now()
          const db = await new Promise((ok, no) => { const r = indexedDB.open('hoops', 1); r.onsuccess = () => ok(r.result); r.onerror = no })
          const put = (store, v) => new Promise((ok) => { const tx = db.transaction(store, 'readwrite'); tx.objectStore(store).put(v); tx.oncomplete = ok })
          for (let i = 0; i < 18; i++) {
            const at = now - (42 - i * 2.4) * DAY
            const w = 225 + Math.round(i * 40 / 17 / 5) * 5
            await put('sessions', { id: 'p' + i, workout: 'w-seed-a', workoutName: 'Workout A', startedAt: at, endedAt: at + 3600e3,
              sets: [{ item: 'x', exercise: 'barbell-squat', set: 1, weight: w, amount: 5, unit: 'reps', at },
                     { item: 'y', exercise: 'pull-ups', set: 1, weight: null, amount: 6 + Math.floor(i / 5), unit: 'reps', at }] })
          }
          const rows = await new Promise((ok) => { const r = db.transaction('kv').objectStore('kv').get('settings'); r.onsuccess = () => ok(r.result) })
          const s = rows ? rows.value : {}
          const metrics = []
          for (let i = 0; i < 12; i++) metrics.push({ kind: 'bodyweight', value: 200 - i * 0.5, at: now - (28 - i * 2.4) * DAY })
          metrics.push({ kind: 'vertical', value: 25, at: now - 40 * DAY }, { kind: 'vertical-run', value: 29, at: now - 40 * DAY })
          await put('kv', { key: 'settings', value: { ...s, metrics, reach: 96, goals: [{ id: 'g1', kind: 'strength', value: 1.75 }, { id: 'g2', kind: 'bodyweight', value: 190 }] } })
        }""")
        pp.goto(BASE + "#/projections")
        pp.reload()
        expect(pp.get_by_role("heading", name="Progress", exact=True)).to_be_visible()
        expect(pp.get_by_role("link", name="Progress")).to_have_attribute("aria-current", "page")
        expect(pp.locator(".proj-card", has_text="Barbell Squat").locator(".proj-chart")).to_be_visible()
        expect(pp.locator(".proj-card", has_text="Strength for your size").locator(".proj-chart")).to_be_visible()
        expect(pp.locator(".proj-card", has_text="Running vertical")).to_contain_text("Rough")
        expect(pp.locator(".milestone", has_text="Squat 2× body weight")).to_contain_text(re.compile("Around|Not within"))
        expect(pp.locator(".badge-shelf .shelf-item", has_text="Strength for your size")).to_contain_text("Silver")
        pp.wait_for_timeout(300)
        pp.screenshot(path=f"{SHOTS}/09a-projections.png")
        strength = pp.locator(".proj-card", has_text="Strength for your size")
        strength.scroll_into_view_if_needed()
        box = strength.locator(".proj-chart").bounding_box()
        pp.mouse.click(box["x"] + box["width"] * 0.85, box["y"] + box["height"] * 0.5)
        expect(strength.locator(".proj-tip")).to_contain_text("projected")
        pp.screenshot(path=f"{SHOTS}/09b-projections-strength.png")
        pp.locator(".proj-card", has_text="Running vertical").scroll_into_view_if_needed()
        pp.screenshot(path=f"{SHOTS}/09c-projections-vertical.png")
        pp.locator(".proj-card", has_text="Barbell Squat").scroll_into_view_if_needed()
        pp.screenshot(path=f"{SHOTS}/09e-progress-lifts.png")
        pp.locator(".badge-shelf").scroll_into_view_if_needed()
        pp.screenshot(path=f"{SHOTS}/09f-badge-shelf.png")
        pp.locator(".card", has_text="When you'll get there").scroll_into_view_if_needed()
        pp.screenshot(path=f"{SHOTS}/09d-projections-milestones.png")
        proj.close()

        demo_ok = page.evaluate("1")
        browser.close()

    real = [e for e in errors if "favicon" not in e]
    print("console errors:", real or "none")
    print("e2e passed" if not real else "e2e passed with console errors")


if __name__ == "__main__":
    main()
