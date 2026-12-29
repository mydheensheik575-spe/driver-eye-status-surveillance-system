# Eye-Guard: Driver Surveillance System (Offline Guide)

This guide documents how the **Eye-Guard: Intelligent Driver Surveillance System** is configured to run **100% OFFLINE** on a Windows laptop without requiring an internet connection.

---

## 1. Overview of Offline Architecture

All external Content Delivery Networks (CDNs), Google Fonts, MediaPipe cloud task models, and WASM runtimes have been replaced with local assets stored directly inside the project folder:

```
sheik project/
├── backup_pre_offline/        # Automatic backup of pre-offline files
├── fonts/                     # Local WOFF2 fonts & stylesheet
│   ├── fonts.css              # Local @font-face declarations
│   └── font_*.woff2           # Orbitron and Rajdhani font binaries
├── libs/                      # Local JavaScript & WASM libraries
│   ├── mediapipe/
│   │   ├── vision_bundle.mjs  # Local MediaPipe Tasks Vision ES Module
│   │   └── wasm/              # Local MediaPipe WASM binaries & runtimes
│   │       ├── vision_wasm_internal.js
│   │       ├── vision_wasm_internal.wasm
│   │       ├── vision_wasm_nosimd_internal.js
│   │       └── vision_wasm_nosimd_internal.wasm
│   ├── gsap.min.js            # GSAP animations
│   ├── opencv.js              # OpenCV.js computer vision engine
│   ├── OrbitControls.js       # Three.js camera controls
│   └── three.min.js           # Three.js 3D engine
├── models/
│   └── face_landmarker.task   # Local Face Landmarker AI model binary
├── arduino_buzzer/
│   └── arduino_buzzer.ino     # Arduino Uno controller sketch
├── check_offline.py           # Verification tool to audit offline readiness
├── download_offline_assets.py # Downloader utility (if assets ever need refresh)
├── drowsiness_logs.txt        # Local surveillance event logs
├── index.html                 # Main dashboard UI
├── main.js                    # Vision pipeline, EAR/MAR calculation, alarm logic
├── server.py                  # Local Flask server and Arduino serial driver
├── start_app.bat              # One-click Windows startup batch script
└── style.css                  # Futuristic cyberpunk HUD styling
```

---

## 2. Low-RAM Laptop Optimizations & Performance Tuning

To ensure smooth, responsive performance on laptops:
1. **Camera Stream Resolution**: Webcam resolution set to `640 × 480` (ideal) to ensure crisp facial landmark identification while keeping CPU usage minimal.
2. **Real-time Zero-Lag Tracking**: Landmark inference synchronizes directly with the camera's video frames, eliminating display lag so the face mesh remains locked directly over facial features.
3. **Synchronized Overlay**: The video feed and canvas overlay share identical absolute bounding boxes, `object-fit: cover`, and horizontal mirror transformations, ensuring 1:1 pixel accuracy.
4. **OpenCV Memory Management**: Tag tracking templates and processing matrices (`cv.Mat`) are explicitly freed (`.delete()`) to prevent heap leaks.
5. **Three.js Optimization**: Cyberpunk background particle count optimized from 2000 to 400.

---

## 3. Improved Detection & Alarm Logic

- **Detection Confidence Tuning**: Thresholds set to `0.25` for detection, presence, and tracking so detection remains stable in low or uneven ambient lighting.
- **15-Frame Persistence Buffer**: Momentary blinks or single-frame drops do not cause false "NO FACE DETECTED" flickering.
- **Separated "NO FACE DETECTED" State**: If the driver steps out or the camera is blocked for > 15 frames (~500ms), the system displays `NO DRIVER / NO FACE DETECTED` in amber instead of erroneously classifying it as closed eyes.
- **True Drowsiness Trigger**: The alarm is only triggered when a face is detected **AND** eye openness drops below 30% continuously for 3+ seconds.
- **Immediate Alarm Reset**: When eyes open or driver turns away, the alarm resets cleanly.

---

## 4. How to Launch the Application

Double-click `start_app.bat` inside the project folder, or run the following in terminal:

```powershell
# From the project directory:
..\.venv\Scripts\python.exe server.py
```

Then open your browser to:
**[http://localhost:8000](http://localhost:8000)**

---

## 5. How to Run the Offline Checker

Before disconnecting from the network or taking the laptop on the road, verify offline readiness by running:

```powershell
..\.venv\Scripts\python.exe check_offline.py
```

Expected output:
```text
=================================================================
  EYE-GUARD: OFFLINE SYSTEM COMPATIBILITY CHECKER
=================================================================

[1] Checking local libraries, WASM runtimes, and AI models:
  [PASS] libs/three.min.js - Three.js 3D library
  [PASS] libs/gsap.min.js - GSAP Animation library
  [PASS] libs/OrbitControls.js - Three.js OrbitControls
  [PASS] libs/opencv.js - OpenCV.js Computer Vision engine
  [PASS] libs/mediapipe/vision_bundle.mjs - MediaPipe Tasks Vision ES Module
  [PASS] libs/mediapipe/wasm/vision_wasm_internal.js - MediaPipe WASM internal runtime
  [PASS] libs/mediapipe/wasm/vision_wasm_internal.wasm - MediaPipe WASM binary
  [PASS] libs/mediapipe/wasm/vision_wasm_nosimd_internal.js - MediaPipe non-SIMD WASM runtime
  [PASS] libs/mediapipe/wasm/vision_wasm_nosimd_internal.wasm - MediaPipe non-SIMD WASM binary
  [PASS] models/face_landmarker.task - MediaPipe Face Landmarker model
  [PASS] fonts/fonts.css - Local Google Fonts stylesheet

[2] Checking required Python dependencies:
  [PASS] Python package 'flask' is installed
  [PASS] Python package 'flask_cors' is installed
  [PASS] Python package 'serial' is installed

[3] Auditing code files for unintended external runtime URLs:
  [PASS] index.html contains 0 external runtime URLs.
  [PASS] style.css contains 0 external runtime URLs.
  [PASS] main.js contains 0 external runtime URLs.

=================================================================
  RESULT: ALL OFFLINE CHECKS PASSED [OK]
  The project is 100% prepared to run completely OFFLINE!
=================================================================
```

---

## 6. How to Test Completely Without Internet

1. **Disconnect Network**: Turn off Wi-Fi or unplug your Ethernet cable.
2. **Start Server**: Double-click `start_app.bat`.
3. **Verify Dashboard**:
   - Dashboard HUD loads with full fonts and cyberpunk styling.
   - 3D particle sphere rotates smoothly.
   - Status in header shows `AI PROCESSOR: ONLINE` and `ARDUINO BUZZER: COM3 (ONLINE)`.
4. **Test Webcam & Face Tracking**: Allow camera permission. The live feed reticle should track your face.
5. **Test Drowsiness Alarm**:
   - Close eyes for 3 seconds.
   - Warning box flashes: `WARNING: DROWSINESS DETECTED`.
   - Browser audio alarm and Arduino buzzer (Pin 8) sound urgently.
   - Open eyes: Alarm silences immediately and logs `ALARM STOPPED: Safe`.
6. **Test "No Face" State**:
   - Step out of camera view or cover the lens.
   - Dashboard displays `NO DRIVER / NO FACE DETECTED`.
   - Alarm does **not** sound.
7. **Test Hardware Buzzer**:
   - Click the `TEST BUZZER` button in the left panel.
   - The Arduino buzzer beeps for 1.5 seconds and stops.

---

## 7. Troubleshooting

| Issue | Cause | Solution |
| :--- | :--- | :--- |
| **Camera not starting** | Browser permission blocked or other app using webcam | Check browser permissions or close other apps using the webcam. |
| **"Accessing via file:// not supported"** | Opening `index.html` directly from Explorer | Always run `start_app.bat` or open `http://localhost:8000`. Web modules and WASM require HTTP. |
| **Arduino buzzer not sounding** | Disconnected USB or wrong COM port | Reconnect the Arduino Uno via USB. The server auto-detects COM3–COM9. |
| **Slow frame rate** | Low CPU/RAM laptop throttled | Ensure background applications are closed. Detection is automatically tuned to 10 FPS for 2 GB RAM. |

---

## 8. Known Limitations

- Opening `index.html` via `file:///` protocol is blocked by modern web browser security restrictions (CORS blocks WASM and ES Module loading on `file://`). The application must always be accessed via the local Flask server at `http://localhost:8000`.
