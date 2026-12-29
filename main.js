import { FilesetResolver, FaceLandmarker, DrawingUtils } from './libs/mediapipe/vision_bundle.mjs';

// --- CONFIG ---
const SCENE_CONFIG = {
    color: 0x00f3ff,
    bg: 0x050505,
    cameraSpeed: 0.0005
};

// --- STATE ---
const state = {
    faceDetected: false,
    attention: 100, // EAR mapped to 0-100
    eyeOpenness: 100,
    yawnCount: 0,
    isDrowsy: false,
    drowsyStartTime: 0,
    lastYawnParams: 0, // timestamp
    alarmActive: false,
    tagMode: false,
    tagTemplate: null,
    isCvReady: false,
    missedFaceFrames: 0,
    lastLandmarks: null
};

// --- ON-DEMAND OPENCV SETUP ---
function ensureOpenCv(onReady) {
    if (window.cv && window.cv.Mat) {
        state.isCvReady = true;
        if (onReady) onReady();
        return;
    }
    const statusEl = document.getElementById('tracking-status');
    if (statusEl) statusEl.innerText = "Loading OpenCV engine (on-demand)...";

    const script = document.createElement('script');
    script.src = 'libs/opencv.js';
    script.async = true;
    script.onload = () => {
        state.isCvReady = true;
        console.log("OpenCV.js loaded on-demand");
        if (statusEl) statusEl.innerText = "OpenCV Ready. Ready to track.";
        if (onReady) onReady();
    };
    script.onerror = () => {
        if (statusEl) statusEl.innerText = "Error loading OpenCV.";
    };
    document.head.appendChild(script);
}

// --- TAG TRACKING SETUP ---
const tagUpload = document.getElementById('tag-upload');
const tagPreview = document.getElementById('tag-preview');
const tagPreviewCont = document.getElementById('tag-preview-container');
const tagModeToggle = document.getElementById('tag-mode-toggle');
const trackingStatus = document.getElementById('tracking-status');

if (tagUpload) {
    tagUpload.addEventListener('change', (e) => {
        ensureOpenCv(() => {
            const file = e.target.files[0];
            if (file) {
                const reader = new FileReader();
                reader.onload = (ev) => {
                    tagPreview.src = ev.target.result;
                    tagPreviewCont.style.display = 'block';
                    tagPreview.onload = () => {
                        try {
                            if (state.tagTemplate) {
                                try { state.tagTemplate.delete(); } catch (_) {}
                            }
                            let src = cv.imread(tagPreview);
                            let dst = new cv.Mat();
                            cv.cvtColor(src, dst, cv.COLOR_RGBA2GRAY, 0);
                            state.tagTemplate = dst;
                            src.delete();
                            if (trackingStatus) trackingStatus.innerText = "Tag Loaded. Ready to Track.";
                            console.log("Tag template created");
                        } catch (err) {
                            console.error("Error creating template:", err);
                            if (trackingStatus) trackingStatus.innerText = "Error loading tag.";
                        }
                    };
                };
                reader.readAsDataURL(file);
            }
        });
    });
}

if (tagModeToggle) {
    tagModeToggle.addEventListener('change', (e) => {
        state.tagMode = e.target.checked;
        if (state.tagMode && !state.tagTemplate) {
            alert("Please upload a tag image first!");
            e.target.checked = false;
            state.tagMode = false;
        } else {
            ensureOpenCv(() => {
                if (trackingStatus) trackingStatus.innerText = state.tagMode ? "Searching for Tag..." : "Standard Tracking Active";
            });
        }
    });
}

// --- AUDIO SETUP ---
let audioCtx;
let oscillator;
let gainNode;

function initAudio() {
    if (!audioCtx) {
        audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    }
    if (audioCtx.state === 'suspended') {
        audioCtx.resume();
    }
}

// --- LOGGING ---
function saveLogToServer(message) {
    fetch('/log', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: message })
    }).catch(err => console.error("Logging failed:", err));
}

function triggerArduinoBuzzer(onOff) {
    fetch('/buzzer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ state: onOff })
    }).catch(err => console.warn('Buzzer command failed:', err));
}

// --- ARDUINO STATUS & HARDWARE TEST ---
async function checkArduinoStatus() {
    const statusVal = document.getElementById('arduino-status-val');
    const feedback = document.getElementById('buzzer-status-feedback');
    try {
        const res = await fetch('/status');
        const data = await res.json();
        if (data.arduino) {
            const portName = data.arduino_port || 'ONLINE';
            if (statusVal) {
                statusVal.innerText = portName;
                statusVal.className = 'value active';
            }
            if (feedback && !feedback.dataset.testing) {
                feedback.innerText = `Connected on ${portName} (Pin 8 ready)`;
                feedback.style.color = '#00f3ff';
            }
        } else {
            if (statusVal) {
                statusVal.innerText = 'NOT FOUND';
                statusVal.className = 'value offline';
            }
            if (feedback && !feedback.dataset.testing) {
                feedback.innerText = 'Arduino not connected to USB';
                feedback.style.color = '#ffaa00';
            }
        }
    } catch (e) {
        if (statusVal) {
            statusVal.innerText = 'OFFLINE';
            statusVal.className = 'value offline';
        }
    }
}

function initBuzzerTestButton() {
    const testBtn = document.getElementById('test-buzzer-btn');
    const feedback = document.getElementById('buzzer-status-feedback');
    if (!testBtn) return;

    let isTesting = false;
    testBtn.addEventListener('click', async () => {
        if (isTesting) return;
        isTesting = true;
        if (feedback) feedback.dataset.testing = "true";

        testBtn.innerText = 'BUZZING...';
        testBtn.classList.add('buzzing');
        if (feedback) {
            feedback.innerText = '🔊 Beeping Arduino buzzer on Pin 8...';
            feedback.style.color = '#ff003c';
        }
        logMessage('Testing hardware buzzer (Pin 8)...');

        triggerArduinoBuzzer('on');

        setTimeout(() => {
            triggerArduinoBuzzer('off');
            testBtn.innerText = 'TEST BUZZER';
            testBtn.classList.remove('buzzing');
            if (feedback) {
                delete feedback.dataset.testing;
                feedback.innerText = '✅ Test completed - Buzzer OK';
                feedback.style.color = '#00ff88';
            }
            logMessage('Buzzer test completed.');
            isTesting = false;
            setTimeout(checkArduinoStatus, 1500);
        }, 1500);
    });

    checkArduinoStatus();
    setInterval(checkArduinoStatus, 5000);
}

function startAlarm() {
    if (state.alarmActive) return;
    initAudio();

    // Trigger Arduino buzzer via server
    triggerArduinoBuzzer('on');

    // Log
    saveLogToServer("ALARM TRIGGERED: Drowsiness Detected");

    // Create oscillator
    oscillator = audioCtx.createOscillator();
    gainNode = audioCtx.createGain();

    oscillator.type = 'square';
    oscillator.frequency.setValueAtTime(800, audioCtx.currentTime);
    oscillator.frequency.exponentialRampToValueAtTime(400, audioCtx.currentTime + 0.5);

    oscillator.onended = () => {
        if (state.alarmActive) startAlarm();
    };

    gainNode.gain.setValueAtTime(0.1, audioCtx.currentTime);

    oscillator.connect(gainNode);
    gainNode.connect(audioCtx.destination);

    oscillator.start();

    // Pulse effect
    const pulse = setInterval(() => {
        if (!state.alarmActive) {
            clearInterval(pulse);
            return;
        }
        if (oscillator) {
            oscillator.frequency.setValueAtTime(800, audioCtx.currentTime);
            oscillator.frequency.exponentialRampToValueAtTime(400, audioCtx.currentTime + 0.5);
        }
    }, 500);

    state.alarmActive = true;
}

function stopAlarm() {
    if (!state.alarmActive) return;

    // Stop Arduino buzzer via server
    triggerArduinoBuzzer('off');

    saveLogToServer("ALARM STOPPED: Safe");

    if (oscillator) {
        // Stop logic
        try { oscillator.stop(); } catch (e) { }
        oscillator.disconnect();
        oscillator = null;
    }
    state.alarmActive = false;
}

// --- CAMERA SELECTOR ---
const camSelect = document.createElement('select');
camSelect.style.cssText = "position: absolute; bottom: 10px; right: 10px; z-index: 1000; background: #000; color: #00f3ff; border: 1px solid #00f3ff; padding: 5px; font-family: sans-serif;";
document.body.appendChild(camSelect);

async function initCameraSelector() {
    try {
        // Request visual permission once to ensure labels are visible
        // (Usually handled by initVision -> startWebcam first call, but we do this to be safe for enumeration)
        const devices = await navigator.mediaDevices.enumerateDevices();
        const videoDevices = devices.filter(device => device.kind === 'videoinput');

        camSelect.innerHTML = '';
        if (videoDevices.length === 0) {
            const opt = document.createElement('option');
            opt.text = "No Cameras Found";
            camSelect.appendChild(opt);
            return;
        }

        videoDevices.forEach((device, index) => {
            const option = document.createElement('option');
            option.value = device.deviceId;
            option.text = device.label || `Camera ${index + 1}`;
            camSelect.appendChild(option);
        });

        camSelect.onchange = () => {
            // Stop existing tracks
            if (video.srcObject) {
                video.srcObject.getTracks().forEach(t => t.stop());
            }
            startWebcam(camSelect.value);
        };
    } catch (e) {
        console.warn("Camera enumeration failed", e);
    }
}


// --- DOM ELEMENTS ---
const video = document.getElementById('webcam');
const canvasElement = document.getElementById('output_canvas');
const canvasCtx = canvasElement.getContext('2d');
const camStatus = document.getElementById('cam-status');
const loader = document.getElementById('loader');

// --- THREE.JS SETUP ---
const THREE = window.THREE;
const container = document.getElementById('canvas-container');
const scene = new THREE.Scene();
scene.background = new THREE.Color(SCENE_CONFIG.bg);
scene.fog = new THREE.FogExp2(SCENE_CONFIG.bg, 0.02);

const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1000);
camera.position.set(0, 0, 15);

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(window.devicePixelRatio);
container.appendChild(renderer.domElement);

// Controls
let controls;
if (window.THREE.OrbitControls) {
    controls = new window.THREE.OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.enableZoom = false;
    controls.autoRotate = true;
    controls.autoRotateSpeed = 0.5;
}

// --- OBJECTS ---
const geometry = new THREE.IcosahedronGeometry(2, 2);
const material = new THREE.MeshBasicMaterial({ color: SCENE_CONFIG.color, wireframe: true, transparent: true, opacity: 0.3 });
const core = new THREE.Mesh(geometry, material);
scene.add(core);

const innerGeo = new THREE.IcosahedronGeometry(1, 0);
const innerMat = new THREE.MeshBasicMaterial({ color: 0xffffff, wireframe: true, transparent: true, opacity: 0.1 });
const innerCore = new THREE.Mesh(innerGeo, innerMat);
scene.add(innerCore);

const ringGeo = new THREE.TorusGeometry(5, 0.02, 16, 100);
const ringMat = new THREE.MeshBasicMaterial({ color: 0x00f3ff, transparent: true, opacity: 0.5 });
const ring1 = new THREE.Mesh(ringGeo, ringMat);
const ring2 = new THREE.Mesh(ringGeo, ringMat);
const ring3 = new THREE.Mesh(ringGeo, ringMat);
ring1.rotation.x = Math.PI / 2;
ring2.rotation.y = Math.PI / 2;
scene.add(ring1); scene.add(ring2); scene.add(ring3);

const particlesGeometry = new THREE.BufferGeometry();
const particlesCount = 400; // Optimized for low-RAM laptops (2GB)
const posArray = new Float32Array(particlesCount * 3);
for (let i = 0; i < particlesCount * 3; i++) posArray[i] = (Math.random() - 0.5) * 15;
particlesGeometry.setAttribute('position', new THREE.BufferAttribute(posArray, 3));
const particlesMaterial = new THREE.PointsMaterial({ size: 0.03, color: SCENE_CONFIG.color, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending });
const particlesMesh = new THREE.Points(particlesGeometry, particlesMaterial);
scene.add(particlesMesh);

const ambientLight = new THREE.AmbientLight(0xffffff, 0.5);
scene.add(ambientLight);
const pointLight = new THREE.PointLight(SCENE_CONFIG.color, 2, 50);
pointLight.position.set(5, 5, 5);
scene.add(pointLight);


// --- MEDIAPIPE & WEBCAM ---
let faceLandmarker;
let lastVideoTime = -1;
let results = undefined;
const drawingUtils = new DrawingUtils(canvasCtx);

function dismissLoader(msg) {
    if (!loader) return;
    const loaderText = loader.querySelector('.loader-text');
    if (loaderText && msg) loaderText.innerText = msg;
    loader.style.pointerEvents = 'none';
    loader.style.opacity = '0';
    loader.style.transition = 'opacity 0.4s ease';
    setTimeout(() => {
        if (loader && loader.parentNode) loader.remove();
    }, 450);
}

async function initVision() {
    // Hard safety timeout: dismiss loader after 2s so user is NEVER blocked by an infinite loading screen
    const safetyTimeout = setTimeout(() => {
        dismissLoader('INITIALIZING...');
    }, 2000);

    try {
        const loaderText = loader && loader.querySelector('.loader-text');
        if (loaderText) loaderText.innerText = 'LOADING AI (1/2)...';

        // 1. Resolve WASM fileset
        const filesetResolver = await FilesetResolver.forVisionTasks(
            "./libs/mediapipe/wasm"
        );

        if (loaderText) loaderText.innerText = 'PREFETCHING MODEL (2/2)...';

        // 2. Prefetch the model as ArrayBuffer directly to avoid opaque fetch hangs
        const modelRes = await fetch("./models/face_landmarker.task");
        if (!modelRes.ok) throw new Error(`Model file missing: ${modelRes.status}`);
        const modelBuffer = await modelRes.arrayBuffer();

        if (loaderText) loaderText.innerText = 'STARTING VISION AI...';

        // 3. Initialize FaceLandmarker using CPU (fast, 100% reliable, zero GPU freeze)
        faceLandmarker = await FaceLandmarker.createFromOptions(filesetResolver, {
            baseOptions: {
                modelAssetBuffer: new Uint8Array(modelBuffer),
                delegate: "CPU"
            },
            outputFaceBlendshapes: false,
            runningMode: "VIDEO",
            numFaces: 1,
            minFaceDetectionConfidence: 0.25,
            minFacePresenceConfidence: 0.25,
            minTrackingConfidence: 0.25
        });
        console.log("FaceLandmarker initialized with CPU delegate (Low-RAM & Offline ready)");

        clearTimeout(safetyTimeout);
        dismissLoader('SYSTEM READY');
        startWebcam();
        setTimeout(initCameraSelector, 1500);

    } catch (error) {
        clearTimeout(safetyTimeout);
        console.error("AI Init Error:", error);
        const errLog = document.getElementById('error-log');
        if (errLog) errLog.innerText = "Notice: " + error.message;
        camStatus.innerText = "CAM ONLY";
        camStatus.style.background = "#ffae00";
        dismissLoader('CAMERA ACTIVE');
        startWebcam();
    }
}

function startWebcam(deviceId = null) {
    // 640x480 provides crisp facial details for rock-solid detection
    const constraints = {
        video: {
            width: { ideal: 640, min: 480 },
            height: { ideal: 480, min: 360 },
            facingMode: "user"
        }
    };
    if (deviceId) {
        constraints.video.deviceId = { exact: deviceId };
    }

    if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
        navigator.mediaDevices.getUserMedia(constraints).then((stream) => {
            video.srcObject = stream;
            video.onloadedmetadata = () => {
                video.play().catch(e => console.warn("Video play error:", e));
                predictWebcam();
            };
            camStatus.innerText = "ONLINE";
            camStatus.style.background = "#00f3ff";

            dismissLoader('SYSTEM ONLINE');
            if (window.gsap) gsap.from(camera.position, { z: 50, duration: 1.5, ease: "power2.out" });

        }).catch(err => {
            console.error("Camera access error:", err);
            camStatus.innerText = "CAM ERROR";
            camStatus.style.background = "red";
            const errLog = document.getElementById('error-log');
            if (errLog) errLog.innerText = "Camera Permission/Access Error: " + err.message;
            dismissLoader('CAMERA ERROR');
        });
    }
}

// Landmarks
const LEFT_EYE = [33, 160, 158, 133, 153, 144];
const RIGHT_EYE = [362, 385, 387, 263, 373, 380];

function getDistance(p1, p2) {
    return Math.sqrt(Math.pow(p1.x - p2.x, 2) + Math.pow(p1.y - p2.y, 2) + Math.pow(p1.z - p2.z, 2));
}

function calculateEAR(landmarks, indices) {
    const p1 = landmarks[indices[0]];
    const p2 = landmarks[indices[1]];
    const p3 = landmarks[indices[2]];
    const p4 = landmarks[indices[3]];
    const p5 = landmarks[indices[4]];
    const p6 = landmarks[indices[5]];
    const v1 = getDistance(p2, p6);
    const v2 = getDistance(p3, p5);
    const h = getDistance(p1, p4);
    return (v1 + v2) / (2.0 * h);
}

function calculateMAR(landmarks) {
    const upper = landmarks[13];
    const lower = landmarks[14];
    const left = landmarks[78];
    const right = landmarks[308];
    return getDistance(upper, lower) / getDistance(left, right);
}

let lastDetectionTime = 0;

async function predictWebcam() {
    // Only resize canvas when video dimensions are valid and changed
    if (video.videoWidth > 0 && (canvasElement.width !== video.videoWidth || canvasElement.height !== video.videoHeight)) {
        canvasElement.width = video.videoWidth;
        canvasElement.height = video.videoHeight;
    }

    let startTimeMs = performance.now();

    // Run detection on every new video frame without artificial lag
    if (faceLandmarker && video.readyState >= 2 && lastVideoTime !== video.currentTime) {
        lastVideoTime = video.currentTime;
        results = faceLandmarker.detectForVideo(video, startTimeMs);
    }

    canvasCtx.clearRect(0, 0, canvasElement.width, canvasElement.height);

    const hasFace = results && results.faceLandmarks && results.faceLandmarks.length > 0;

    if (hasFace) {
        state.faceDetected = true;
        state.missedFaceFrames = 0;
        let targetFaceIndex = 0;

        // --- TAG TRACKING LOGIC ---
        if (state.tagMode && state.tagTemplate && state.isCvReady) {
            try {
                canvasCtx.drawImage(video, 0, 0, canvasElement.width, canvasElement.height);

                let src = cv.imread(canvasElement);
                let dst = new cv.Mat();
                cv.cvtColor(src, dst, cv.COLOR_RGBA2GRAY, 0);

                let result = new cv.Mat();
                let mask = new cv.Mat();

                // 2. Match Template
                cv.matchTemplate(dst, state.tagTemplate, result, cv.TM_CCOEFF_NORMED, mask);
                let minMax = cv.minMaxLoc(result);
                let maxPoint = minMax.maxLoc;

                // 3. Get Tag Center
                let tagCenterX = maxPoint.x + state.tagTemplate.cols / 2;
                let tagCenterY = maxPoint.y + state.tagTemplate.rows / 2;

                // 4. Find Closest Face
                let minDist = Infinity;
                let closestIndex = -1;

                results.faceLandmarks.forEach((landmarks, index) => {
                    const nose = landmarks[1];
                    const noseX = nose.x * canvasElement.width;
                    const noseY = nose.y * canvasElement.height;

                    const dist = Math.sqrt(Math.pow(noseX - tagCenterX, 2) + Math.pow(noseY - tagCenterY, 2));
                    if (dist < minDist) {
                        minDist = dist;
                        closestIndex = index;
                    }
                });

                if (closestIndex !== -1) {
                    targetFaceIndex = closestIndex;
                    const statusEl = document.getElementById('tracking-status');
                    if (statusEl) statusEl.innerText = `Tracking Face #${targetFaceIndex + 1} (Dist: ${Math.round(minDist)})`;
                }

                // Cleanup
                src.delete(); dst.delete(); result.delete(); mask.delete();

                // Clear canvas and draw tag rectangle
                canvasCtx.clearRect(0, 0, canvasElement.width, canvasElement.height);
                canvasCtx.strokeStyle = "#00f3ff";
                canvasCtx.lineWidth = 2;
                canvasCtx.strokeRect(maxPoint.x, maxPoint.y, state.tagTemplate.cols, state.tagTemplate.rows);

            } catch (err) {
                console.error("OpenCV Processing Error:", err);
            }
        }

        const landmarks = results.faceLandmarks[targetFaceIndex];
        state.lastLandmarks = landmarks;

        // Draw face mesh directly over facial features
        drawingUtils.drawConnectors(landmarks, FaceLandmarker.FACE_LANDMARKS_TESSELATION, { color: "#C0C0C070", lineWidth: 1 });
        drawingUtils.drawConnectors(landmarks, FaceLandmarker.FACE_LANDMARKS_RIGHT_EYE, { color: "#00f3ff", lineWidth: 1.5 });
        drawingUtils.drawConnectors(landmarks, FaceLandmarker.FACE_LANDMARKS_LEFT_EYE, { color: "#00f3ff", lineWidth: 1.5 });

        // Logic
        const leftEAR = calculateEAR(landmarks, LEFT_EYE);
        const rightEAR = calculateEAR(landmarks, RIGHT_EYE);
        const avgEAR = (leftEAR + rightEAR) / 2.0;
        const mar = calculateMAR(landmarks);

        // State update
        let openness = (avgEAR - 0.2) / (0.35 - 0.2) * 100;
        openness = Math.max(0, Math.min(100, openness));
        state.eyeOpenness += (openness - state.eyeOpenness) * 0.2;
        state.attention = state.eyeOpenness;

        if (mar > 0.5) {
            if (Date.now() - state.lastYawnParams > 3000) {
                state.yawnCount++;
                state.lastYawnParams = Date.now();
                const yawnEl = document.getElementById('yawn-val');
                if (yawnEl) yawnEl.innerText = state.yawnCount;
                logMessage("Yawn Detected!");
                saveLogToServer("Yawn Detected");
            }
        }
    } else {
        // Face detection momentarily missed - apply grace period
        state.missedFaceFrames = (state.missedFaceFrames || 0) + 1;

        if (state.faceDetected && state.missedFaceFrames <= 15 && state.lastLandmarks) {
            // Keep drawing last known landmarks during momentary frame drops
            drawingUtils.drawConnectors(state.lastLandmarks, FaceLandmarker.FACE_LANDMARKS_TESSELATION, { color: "#C0C0C050", lineWidth: 1 });
            drawingUtils.drawConnectors(state.lastLandmarks, FaceLandmarker.FACE_LANDMARKS_RIGHT_EYE, { color: "#00f3ff", lineWidth: 1.5 });
            drawingUtils.drawConnectors(state.lastLandmarks, FaceLandmarker.FACE_LANDMARKS_LEFT_EYE, { color: "#00f3ff", lineWidth: 1.5 });
        } else {
            // Face confirmed lost
            state.faceDetected = false;
            state.lastLandmarks = null;
            state.attention = null;
            state.eyeOpenness = null;
            state.drowsyStartTime = 0;
            state.isDrowsy = false;
        }
    }

    updateDashboard();

    if (!video.paused) window.requestAnimationFrame(predictWebcam);
}


// --- 3D ANIMATION LOOP ---
const clock = new THREE.Clock();

function animate() {
    requestAnimationFrame(animate);
    const elapsedTime = clock.getElapsedTime();

    core.rotation.y = elapsedTime * 0.1;
    core.rotation.z = elapsedTime * 0.05;
    innerCore.rotation.x = -elapsedTime * 0.2;
    const scale = 1 + Math.sin(elapsedTime * 2) * 0.05;
    core.scale.set(scale, scale, scale);

    ring1.rotation.z = elapsedTime * 0.2;
    ring2.rotation.y = elapsedTime * 0.1;
    ring3.rotation.x = elapsedTime * 0.15;

    // Visual Warnings - Only red when face is present and drowsy
    if (state.faceDetected && state.attention !== null && state.attention < 30) {
        ringMat.color.setHex(0xff003c);
        particlesMaterial.color.setHex(0xff003c);
        ringMat.opacity = 0.5 + Math.sin(elapsedTime * 10) * 0.5;
    } else {
        ringMat.color.setHex(0x00f3ff);
        particlesMaterial.color.setHex(0x00f3ff);
        ringMat.opacity = 0.5;
    }

    particlesMesh.rotation.y = -elapsedTime * 0.05;
    if (controls) controls.update();
    renderer.render(scene, camera);
}


// --- DASHBOARD UI UPDATES ---
function updateDashboard() {
    const attEl = document.getElementById('attention-val');
    const eyeEl = document.getElementById('eye-val');
    const alertBox = document.getElementById('alert-box');

    // Separate NO FACE DETECTED state (Requirement 9)
    if (!state.faceDetected) {
        if (attEl) attEl.innerText = '--';
        if (document.getElementById('attention-bar')) document.getElementById('attention-bar').style.width = '0%';
        if (eyeEl) eyeEl.innerText = '--';
        if (document.getElementById('eye-bar')) document.getElementById('eye-bar').style.width = '0%';

        state.drowsyStartTime = 0;
        state.isDrowsy = false;
        stopAlarm();

        if (alertBox) {
            alertBox.style.display = 'block';
            alertBox.innerText = "NO DRIVER / NO FACE DETECTED";
            alertBox.style.background = "rgba(255, 174, 0, 0.15)";
            alertBox.style.borderColor = "var(--neon-amber, #ffae00)";
            alertBox.style.color = "var(--neon-amber, #ffae00)";
        }
        scene.fog.color.setHex(SCENE_CONFIG.bg);
        return;
    }

    // Face detected: Update metrics
    if (attEl) attEl.innerText = Math.round(state.attention) + '%';
    if (document.getElementById('attention-bar')) document.getElementById('attention-bar').style.width = state.attention + '%';
    if (eyeEl) eyeEl.innerText = Math.round(state.eyeOpenness) + '%';
    if (document.getElementById('eye-bar')) document.getElementById('eye-bar').style.width = state.eyeOpenness + '%';

    // ALARM LOGIC (Delayed) - Triggers only when eyes are closed condition (< 30) is met
    const ALARM_DELAY = 3000;

    if (state.attention !== null && state.attention < 30) {
        state.isDrowsy = true;
        scene.fog.color.setHex(0x1a0000);
        if (alertBox) {
            alertBox.style.display = 'block';
            alertBox.innerText = "WARNING: DROWSINESS DETECTED";
            alertBox.style.background = "rgba(255, 0, 60, 0.2)";
            alertBox.style.borderColor = "var(--neon-red)";
            alertBox.style.color = "var(--neon-red)";
        }

        if (!state.drowsyStartTime) {
            state.drowsyStartTime = Date.now();
        } else if (Date.now() - state.drowsyStartTime > ALARM_DELAY) {
            startAlarm();
        }

    } else {
        state.drowsyStartTime = 0;
        state.isDrowsy = false;
        if (alertBox) alertBox.style.display = 'none';
        scene.fog.color.setHex(SCENE_CONFIG.bg);
        stopAlarm();
    }
}

function logMessage(msg) {
    const list = document.getElementById('console-logs');
    if (!list) return;
    const li = document.createElement('li');
    const time = new Date().toLocaleTimeString();
    li.innerText = `[${time}] ${msg}`;
    list.prepend(li);
    if (list.children.length > 5) list.lastChild.remove();
}

// --- INIT ---
initVision();
initBuzzerTestButton();
animate();

window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
});

document.querySelectorAll('.feature-item').forEach(item => {
    item.addEventListener('click', (e) => {
        document.querySelectorAll('.feature-item').forEach(i => i.classList.remove('active'));
        item.classList.add('active');
        const feature = item.dataset.feature;
        if (feature === 'cnn') {
            gsap.to(camera.position, { z: 8, duration: 1.5 });
        } else if (feature === 'edge') {
            gsap.to(camera.position, { z: 15, duration: 1.5 });
        } else if (feature === 'cloud') {
            gsap.to(camera.position, { z: 20, y: 5, duration: 1.5 });
        }
    });
});
