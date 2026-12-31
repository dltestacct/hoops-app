"""Renders a small still of every library exercise to public/thumbs/<id>.webp.

Usage: npx vite --port 5199 &   then   python3 tools/thumbs/render.py http://127.0.0.1:5199 <catalog.json> [workers]
Re-run only for new exercises: existing files are skipped.
"""
import io, json, os, sys, threading
from PIL import Image
from playwright.sync_api import sync_playwright

BASE, CATALOG = sys.argv[1], sys.argv[2]
WORKERS = int(sys.argv[3]) if len(sys.argv) > 3 else 3
OUT = "public/thumbs"
os.makedirs(OUT, exist_ok=True)
ids = [e["id"] for e in json.load(open(CATALOG)) if not os.path.exists(f"{OUT}/{e['id']}.webp")]
failed, lock = [], threading.Lock()

def work(chunk):
    proxy = os.environ.get("HTTPS_PROXY")
    with sync_playwright() as p:
        b = p.chromium.launch(proxy={"server": proxy, "bypass": "127.0.0.1,localhost"} if proxy else None,
                              args=["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"])
        page = b.new_page(viewport={"width": 160, "height": 160}, device_scale_factor=1.5)
        page.goto(f"{BASE}/tools/thumbs/thumb.html")
        page.wait_for_function("window.ready === true", timeout=60000)
        for i in chunk:
            try:
                page.evaluate("id => window.show(id)", i)
                png = page.locator("#c").screenshot(omit_background=True)
                Image.open(io.BytesIO(png)).convert("RGBA").save(f"{OUT}/{i}.webp", "WEBP", quality=72, method=6)
            except Exception as e:
                with lock:
                    failed.append((i, str(e)[:80]))
        b.close()

chunks = [ids[k::WORKERS] for k in range(WORKERS)]
threads = [threading.Thread(target=work, args=(c,)) for c in chunks]
[t.start() for t in threads]
[t.join() for t in threads]
print(f"rendered {len(ids) - len(failed)}, failed {len(failed)}")
for f in failed[:20]: print(f)
