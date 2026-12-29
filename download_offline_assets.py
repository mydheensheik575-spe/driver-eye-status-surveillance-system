import os
import urllib.request
import re
import sys

BASE_DIR = os.path.dirname(os.path.abspath(__file__))

LIBS_DIR = os.path.join(BASE_DIR, "libs")
MEDIAPIPE_DIR = os.path.join(LIBS_DIR, "mediapipe")
MEDIAPIPE_WASM_DIR = os.path.join(MEDIAPIPE_DIR, "wasm")
MODELS_DIR = os.path.join(BASE_DIR, "models")
FONTS_DIR = os.path.join(BASE_DIR, "fonts")

for d in [LIBS_DIR, MEDIAPIPE_DIR, MEDIAPIPE_WASM_DIR, MODELS_DIR, FONTS_DIR]:
    os.makedirs(d, exist_ok=True)

HEADERS = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
}

DOWNLOADS = [
    # Visual libs
    ("libs/three.min.js", "https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js"),
    ("libs/gsap.min.js", "https://cdnjs.cloudflare.com/ajax/libs/gsap/3.12.2/gsap.min.js"),
    ("libs/OrbitControls.js", "https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/controls/OrbitControls.js"),
    ("libs/opencv.js", "https://docs.opencv.org/4.8.0/opencv.js"),

    # MediaPipe JS bundle & WASM
    ("libs/mediapipe/vision_bundle.mjs", "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs"),
    ("libs/mediapipe/wasm/vision_wasm_internal.js", "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm/vision_wasm_internal.js"),
    ("libs/mediapipe/wasm/vision_wasm_internal.wasm", "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm/vision_wasm_internal.wasm"),
    ("libs/mediapipe/wasm/vision_wasm_nosimd_internal.js", "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm/vision_wasm_nosimd_internal.js"),
    ("libs/mediapipe/wasm/vision_wasm_nosimd_internal.wasm", "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm/vision_wasm_nosimd_internal.wasm"),

    # Face Landmarker Task Model
    ("models/face_landmarker.task", "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task"),
]

def download_file(rel_path, url):
    dest = os.path.join(BASE_DIR, rel_path.replace("/", os.sep))
    print(f"Downloading {rel_path}...")
    req = urllib.request.Request(url, headers=HEADERS)
    with urllib.request.urlopen(req, timeout=60) as resp, open(dest, "wb") as f:
        data = resp.read()
        f.write(data)
    size_mb = os.path.getsize(dest) / (1024 * 1024)
    print(f"  -> Saved {rel_path} ({size_mb:.2f} MB)")

def download_fonts():
    font_css_url = "https://fonts.googleapis.com/css2?family=Orbitron:wght@400;500;700;900&family=Rajdhani:wght@300;500;700&display=swap"
    print("Fetching Google Fonts CSS...")
    req = urllib.request.Request(font_css_url, headers=HEADERS)
    with urllib.request.urlopen(req, timeout=30) as resp:
        css = resp.read().decode('utf-8')

    # Find all font URLs
    urls = list(set(re.findall(r'url\((https://[^)]+)\)', css)))
    print(f"Found {len(urls)} distinct font files to download.")

    url_to_local = {}
    for i, u in enumerate(urls):
        filename = f"font_{i+1}.woff2"
        dest = os.path.join(FONTS_DIR, filename)
        req_f = urllib.request.Request(u, headers=HEADERS)
        with urllib.request.urlopen(req_f, timeout=30) as r, open(dest, 'wb') as f:
            f.write(r.read())
        url_to_local[u] = filename

    # Rewrite CSS to local relative paths
    local_css = css
    for u, filename in url_to_local.items():
        local_css = local_css.replace(u, filename)

    local_css_path = os.path.join(FONTS_DIR, "fonts.css")
    with open(local_css_path, "w", encoding="utf-8") as f:
        f.write(local_css)
    print(f"  -> Saved local fonts and fonts.css in {FONTS_DIR}")

if __name__ == "__main__":
    print("=== DOWNLOADING OFFLINE ASSETS ===")
    for rel_path, url in DOWNLOADS:
        try:
            download_file(rel_path, url)
        except Exception as e:
            print(f"ERROR downloading {rel_path}: {e}")
            sys.exit(1)

    try:
        download_fonts()
    except Exception as e:
        print(f"ERROR downloading fonts: {e}")
        sys.exit(1)

    print("=== ALL ASSETS DOWNLOADED SUCCESSFULLY ===")
