"""Re-runnable: drives VeriCall Studio in a browser and records the narrated demo video + poster screenshots.

Prerequisite: the app is running on http://localhost:8765  (see README.md in this folder)
Run:  python -X utf8 make_demo.py            (video + screenshots)
      python -X utf8 make_demo.py shots      (screenshots only)
"""
import sys, time
from pathlib import Path
sys.path.insert(0, r"E:\Reaserch_Paper_work\_tools")
from demo_video import Demo

HERE = Path(__file__).resolve().parent
URL = "http://localhost:8765/"
FAKE_ID = "id17_id2_0007"   # manipulated Celeb-DF v2 test clip (MobileNetV3-Large, call-channel training, original quality)
REAL_ID = "id1_0001"        # genuine test clip


def scroll(p, y, ms=700):
    p.evaluate("y => window.scrollTo({top: y, behavior: 'smooth'})", y)
    time.sleep(ms / 1000)


def route(p, name):
    p.evaluate("n => { location.hash = '#/' + n }", name)
    time.sleep(1.8)
    p.evaluate("window.scrollTo(0,0)")


def pick_video(p, vid):
    p.locator("#m-vid").scroll_into_view_if_needed()
    box = p.locator("#m-vid").bounding_box()
    p.mouse.move(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2, steps=25)
    time.sleep(0.3)
    p.select_option("#m-vid", vid)
    time.sleep(0.8)


def wait_finished(p, timeout=30):
    t0 = time.time()
    while time.time() - t0 < timeout:
        if "Replay" in p.locator("#m-play").inner_text():
            return
        time.sleep(0.3)


def screenshots():
    from playwright.sync_api import sync_playwright
    shots = HERE / "screenshots"; shots.mkdir(exist_ok=True)
    with sync_playwright() as pw:
        br = pw.chromium.launch()
        p = br.new_context(viewport={"width": 1280, "height": 720}).new_page()
        p.goto(URL, wait_until="domcontentloaded"); time.sleep(2.5)
        p.screenshot(path=str(shots / "screenshot_1_overview.png"))
        route(p, "monitor"); time.sleep(1)
        pick_video(p, FAKE_ID)
        p.click("#m-speed button[data-s='4']"); p.click("#m-play"); wait_finished(p)
        scroll(p, 290); time.sleep(0.5)
        p.screenshot(path=str(shots / "screenshot_2_monitor_alert.png"))
        route(p, "robustness"); scroll(p, 150); time.sleep(0.6)
        p.screenshot(path=str(shots / "screenshot_3_robustness.png"))
        route(p, "performance"); time.sleep(0.8)
        p.screenshot(path=str(shots / "screenshot_4_speed.png"))
        br.close()


def hover(p, sel, dx=0, dy=0, steps=30):
    b = p.locator(sel).first.bounding_box()
    p.mouse.move(b["x"] + b["width"] / 2 + dx, b["y"] + b["height"] / 2 + dy, steps=steps)


N_TITLE = "VeriCall Studio. Real time deepfake detection for video calls."
N_OVER = ("VeriCall scores the face in a call four times a second and raises an alarm. "
          "At original quality, the AUC on Celeb D F version two is about ninety nine point nine percent, an in dataset upper bound.")
N_FAKE = ("The Monitor replays real model outputs through the alarm rule at call speed. "
          "On this manipulated clip, the alert fires within a second.")
N_REAL = "Now a genuine clip. The evidence stays low, and no alert is raised."
N_ROB = ("The key idea: a detector must survive call compression and low light. On the dark, noisy stream, "
         "MobileNet V3 AUC rises from eighty six point five to ninety three point five percent with call channel training.")
N_SPEED = "And it is fast: about nineteen milliseconds per face on a laptop CPU, against a budget of two hundred fifty."
N_LIVE = "The Live page runs the trained weights on a webcam, video or image, and states what it cannot check."
N_END = "Measured on Celeb D F version two with simulated call channels. A flag is a reason for a second check, not proof."


def video():
    d = Demo(str(HERE / "VeriCall_Demo_Video.mp4"), "VeriCall Studio",
             "Real-time deepfake detection for video calls",
             workdir=str(HERE / "_work"), rate=3)
    d.prepare([N_TITLE, N_OVER, N_FAKE, N_REAL, N_ROB, N_SPEED, N_LIVE, N_END])
    T = {}
    with d.run(URL) as p:
        d.title_card(4, N_TITLE)

        # ---- Overview
        def overview():
            d.pause(0.5)
            hover(p, ".grid.g4 .card:nth-child(1)", steps=35); d.pause(1.2)
            hover(p, ".grid.g4 .card:nth-child(3)", steps=35); d.pause(1.5)
            scroll(p, 420, 900)
            hover(p, ".steps", steps=30)
        d.say(N_OVER, overview, caption="Overview: 4 scores per second, CUSUM alarm - AUC ~99.9% at original quality (in-dataset upper bound)")

        # ---- Monitor: manipulated clip
        def monitor_fake():
            scroll(p, 0, 300)
            d.move_click("css=a[data-route=monitor]"); d.pause(1.5)
            pick_video(p, FAKE_ID)
            d.move_click("#m-play", delay=0.3); T["play"] = d.now()
            scroll(p, 330, 800)
        d.say(N_FAKE, monitor_fake, caption="Monitor: manipulated clip - alert raised within 1 s")
        d.pause(max(0.3, 5.0 - (d.now() - T["play"])))

        # ---- Monitor: genuine clip
        def monitor_real():
            pick_video(p, REAL_ID)
            d.move_click("#m-speed button[data-s='4']", delay=0.2)
            d.move_click("#m-play", delay=0.3)
            scroll(p, 330, 600)
        d.say(N_REAL, monitor_real, caption="Monitor: genuine clip (4x speed) - no alert")
        wait_finished(p, 8); d.pause(1.0)

        # ---- Robustness
        def robust():
            scroll(p, 0, 300)
            d.move_click("css=a[data-route=robustness]"); d.pause(1.5)
            scroll(p, 140, 700)
            hover(p, "#r-auc svg", dx=330, dy=0, steps=40)
        d.say(N_ROB, robust, caption="Robustness: standard vs call-channel training - dark + noise stream 86.5% -> 93.5% AUC")

        # ---- Speed
        def speed():
            scroll(p, 0, 300)
            d.move_click("css=a[data-route=performance]"); d.pause(1.5)
            scroll(p, 150, 700)
            hover(p, "#p-chart svg", dx=-160, dy=125, steps=40)
        d.say(N_SPEED, speed, caption="Speed: ~19 ms per face (MobileNetV3-Large, 2 CPU threads) vs 250 ms budget at 4 fps")

        # ---- Live
        def live():
            d.move_click("css=a[data-route=live]"); d.pause(1.5)
            d.move_click("css=details.limits summary", delay=0.3)
            d.pause(0.5)
            scroll(p, 200, 800)
        d.say(N_LIVE, live, caption="Live: engine ready - webcam / video / image, with an honest list of limits")

        # ---- closing card
        p.evaluate("document.getElementById('__cur').style.display='none'")
        d.tagline = "Measured on Celeb-DF v2 with simulated call channels"
        d.title_card(5, N_END, sub="Measured on Celeb-DF v2 under simulated call channels. A flag is a reason for a second check, not proof.")
    return d


def trim_head(seconds=0.65):
    """Cut the ~0.7 s of page loading before the title card appears (video and audio together)."""
    import subprocess, re
    from demo_video import FFMPEG
    mp4 = HERE / "VeriCall_Demo_Video.mp4"; tmp = HERE / "_work" / "trim.mp4"
    subprocess.run([FFMPEG, "-y", "-loglevel", "error", "-ss", str(seconds), "-i", str(mp4), "-c:v", "libx264", "-preset", "medium",
                    "-crf", "22", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", str(tmp)], check=True)
    tmp.replace(mp4)
    nt = mp4.with_suffix(".narration.txt")
    nt.write_text(re.sub(r"\[\s*([\d.]+)s\]", lambda m: "[%5.1fs]" % max(0, float(m.group(1)) - seconds), nt.read_text(encoding="utf-8")), encoding="utf-8")


if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1] == "shots":
        screenshots()
    else:
        screenshots()
        video()
        trim_head()
