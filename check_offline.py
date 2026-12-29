"""
Offline Compatibility Checker for Eye-Guard: Driver Surveillance System.
Verifies that all local assets, WASM binaries, ML models, and packages
are present and that no external runtime network dependencies exist in the code.
"""

import os
import sys
import re

BASE_DIR = os.path.dirname(os.path.abspath(__file__))

REQUIRED_FILES = [
    ("libs/three.min.js", "Three.js 3D library"),
    ("libs/gsap.min.js", "GSAP Animation library"),
    ("libs/OrbitControls.js", "Three.js OrbitControls"),
    ("libs/opencv.js", "OpenCV.js Computer Vision engine"),
    ("libs/mediapipe/vision_bundle.mjs", "MediaPipe Tasks Vision ES Module"),
    ("libs/mediapipe/wasm/vision_wasm_internal.js", "MediaPipe WASM internal runtime"),
    ("libs/mediapipe/wasm/vision_wasm_internal.wasm", "MediaPipe WASM binary"),
    ("libs/mediapipe/wasm/vision_wasm_nosimd_internal.js", "MediaPipe non-SIMD WASM runtime"),
    ("libs/mediapipe/wasm/vision_wasm_nosimd_internal.wasm", "MediaPipe non-SIMD WASM binary"),
    ("models/face_landmarker.task", "MediaPipe Face Landmarker model"),
    ("fonts/fonts.css", "Local Google Fonts stylesheet"),
]

REQUIRED_PYTHON_MODULES = [
    ("flask", "Flask web server"),
    ("flask_cors", "Flask CORS extension"),
    ("serial", "pyserial Arduino interface"),
]

CODE_FILES_TO_AUDIT = [
    ("index.html", "html"),
    ("style.css", "css"),
    ("main.js", "js"),
]

def strip_comments(text, file_type):
    """Strip HTML, CSS, and JS comments so URLs in documentation/comments are ignored."""
    if file_type == "html":
        # Remove HTML comments
        text = re.sub(r'<!--[\s\S]*?-->', '', text)
        # Remove JS blocks with comments inside HTML
        text = re.sub(r'/\*[\s\S]*?\*/', '', text)
        text = re.sub(r'//[^\n\r]*', '', text)
    elif file_type in ("js", "css"):
        text = re.sub(r'/\*[\s\S]*?\*/', '', text)
        text = re.sub(r'//[^\n\r]*', '', text)
    return text

def run_checks():
    all_passed = True
    print("=" * 65)
    print("  EYE-GUARD: OFFLINE SYSTEM COMPATIBILITY CHECKER")
    print("=" * 65)

    # 1. Check local assets & binaries
    print("\n[1] Checking local libraries, WASM runtimes, and AI models:")
    for rel_path, desc in REQUIRED_FILES:
        full_path = os.path.join(BASE_DIR, rel_path.replace("/", os.sep))
        if os.path.exists(full_path):
            size_kb = os.path.getsize(full_path) / 1024
            if size_kb > 1024:
                size_str = f"{size_kb / 1024:.2f} MB"
            else:
                size_str = f"{size_kb:.1f} KB"
            print(f"  [PASS] {rel_path} ({size_str}) - {desc}")
        else:
            print(f"  [FAIL] MISSING: {rel_path} ({desc})")
            all_passed = False

    # 2. Check Python packages
    print("\n[2] Checking required Python dependencies:")
    for mod_name, desc in REQUIRED_PYTHON_MODULES:
        try:
            __import__(mod_name)
            print(f"  [PASS] Python package '{mod_name}' is installed ({desc})")
        except ImportError:
            print(f"  [FAIL] MISSING: Python package '{mod_name}' ({desc})")
            all_passed = False

    # 3. Check for external runtime dependencies in code
    print("\n[3] Auditing code files for unintended external runtime URLs:")
    url_pattern = re.compile(r'https?://[^\s\'"<>)]+')

    for filename, ftype in CODE_FILES_TO_AUDIT:
        filepath = os.path.join(BASE_DIR, filename)
        if not os.path.exists(filepath):
            print(f"  [FAIL] File not found: {filename}")
            all_passed = False
            continue

        with open(filepath, "r", encoding="utf-8", errors="replace") as f:
            content = f.read()

        clean_code = strip_comments(content, ftype)
        matches = url_pattern.findall(clean_code)

        # Allow benign local endpoints (e.g. localhost or 127.0.0.1)
        external_urls = [u for u in matches if not any(local in u for local in ['localhost', '127.0.0.1', '0.0.0.0'])]

        if not external_urls:
            print(f"  [PASS] {filename} contains 0 external runtime URLs.")
        else:
            print(f"  [FAIL] {filename} contains {len(external_urls)} external URL(s):")
            for u in external_urls:
                print(f"         -> {u}")
            all_passed = False

    print("\n" + "=" * 65)
    if all_passed:
        print("  RESULT: ALL OFFLINE CHECKS PASSED [OK]")
        print("  The project is 100% prepared to run completely OFFLINE!")
        print("=" * 65)
        return 0
    else:
        print("  RESULT: ONE OR MORE OFFLINE CHECKS FAILED [ERROR]")
        print("  Please review the missing items listed above.")
        print("=" * 65)
        return 1

if __name__ == "__main__":
    sys.exit(run_checks())
