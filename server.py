import sys
import io
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8', errors='replace')
sys.stderr = io.TextIOWrapper(sys.stderr.buffer, encoding='utf-8', errors='replace')

from flask import Flask, request, jsonify, send_from_directory
from flask_cors import CORS
import datetime
import os
import mimetypes

# Ensure correct MIME types for offline WASM and ES modules
mimetypes.add_type('application/javascript', '.mjs')
mimetypes.add_type('application/javascript', '.js')
mimetypes.add_type('application/wasm', '.wasm')
mimetypes.add_type('application/octet-stream', '.task')
mimetypes.add_type('font/woff2', '.woff2')

# ── Flask App Setup ────────────────────────────────────────────────
app = Flask(__name__, static_folder='.')
CORS(app)  # Allow all cross-origin requests

PORT = 8000
LOG_FILE = "drowsiness_logs.txt"

# ── Arduino Serial Setup ───────────────────────────────────────────
arduino = None

def get_arduino():
    """Find and return an open serial connection to the Arduino."""
    global arduino
    if arduino is not None:
        try:
            if arduino.is_open:
                return arduino
        except Exception:
            arduino = None

    try:
        import serial
        import serial.tools.list_ports
        ports = list(serial.tools.list_ports.comports())
        for p in ports:
            desc = p.description or ''
            if any(kw.lower() in desc.lower() for kw in ['arduino', 'ch340', 'usb serial', 'usb-serial', 'ft232', 'cp210']):
                try:
                    arduino = serial.Serial(p.device, 9600, timeout=1)
                    print(f"[OK] Arduino connected on {p.device} ({p.description})")
                    return arduino
                except Exception as e:
                    print(f"[WARN] Could not connect to {p.device}: {e}")

        # Fallback to common COM ports
        for port in ['COM3', 'COM4', 'COM5', 'COM6', 'COM7', 'COM8', 'COM9']:
            try:
                arduino = serial.Serial(port, 9600, timeout=1)
                print(f"[OK] Arduino connected on {port} (fallback)")
                return arduino
            except Exception:
                pass
    except ImportError:
        print("[WARN] pyserial not installed. Run: pip install pyserial")
    except Exception as e:
        print(f"[WARN] Error scanning serial ports: {e}")

    return None

# Attempt initial connection
get_arduino()
if arduino is None:
    print("[WARN] Arduino NOT found on initial startup. Buzzer will auto-detect on demand.")
# ──────────────────────────────────────────────────────────────────


def write_log(message):
    """Write a timestamped entry to the log file."""
    timestamp = datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    log_entry = f"[{timestamp}] {message}\n"
    with open(LOG_FILE, "a") as f:
        f.write(log_entry)
    print(f"[LOG] {log_entry.strip()}")
    return log_entry.strip()


# ── Routes ────────────────────────────────────────────────────────

@app.route('/')
def index():
    """Serve the main HTML page."""
    return send_from_directory('.', 'index.html')


@app.route('/<path:filename>')
def static_files(filename):
    """Serve static files (JS, CSS, images, etc.)."""
    return send_from_directory('.', filename)


@app.after_request
def add_cache_control_headers(response):
    """Ensure static development code is not aggressively cached by client browser."""
    response.headers['Cache-Control'] = 'no-cache, no-store, must-revalidate'
    response.headers['Pragma'] = 'no-cache'
    response.headers['Expires'] = '0'
    return response


@app.route('/log', methods=['POST'])
def log_event():
    """Receive a drowsiness event and write it to the log file."""
    try:
        data = request.get_json(force=True)
        message = data.get('message', 'No message')
        entry = write_log(message)
        return jsonify({"status": "success", "logged": entry}), 200
    except Exception as e:
        print(f"❌ Error logging: {e}")
        return jsonify({"status": "error", "detail": str(e)}), 500


@app.route('/logs', methods=['GET'])
def get_logs():
    """Return all log entries as JSON (useful for frontend display)."""
    try:
        if not os.path.exists(LOG_FILE):
            return jsonify({"logs": []}), 200
        with open(LOG_FILE, "r") as f:
            lines = [line.strip() for line in f.readlines() if line.strip()]
        return jsonify({"logs": lines}), 200
    except Exception as e:
        return jsonify({"status": "error", "detail": str(e)}), 500


@app.route('/buzzer', methods=['POST'])
def buzzer_control():
    """Send ALARM/STOP command to Arduino via serial."""
    try:
        data = request.get_json(force=True)
        state = data.get('state', 'off')
        ard = get_arduino()

        if ard and ard.is_open:
            cmd = b'ALARM\n' if state == 'on' else b'STOP\n'
            ard.write(cmd)
            ard.flush()
            print(f"[BUZZER {state.upper()}] Sent to Arduino on {ard.port} (Pin 8)")
            return jsonify({"status": "ok", "state": state, "arduino": True, "port": ard.port}), 200
        else:
            print(f"[WARN] Arduino not connected -- buzzer state='{state}' ignored")
            return jsonify({"status": "warning", "detail": "Arduino not connected", "state": state, "arduino": False}), 200
    except Exception as e:
        print(f"[ERROR] Error controlling buzzer: {e}")
        return jsonify({"status": "error", "detail": str(e)}), 500


@app.route('/status', methods=['GET'])
def server_status():
    """Health-check endpoint."""
    ard = get_arduino()
    is_connected = ard is not None and ard.is_open
    return jsonify({
        "status": "running",
        "port": PORT,
        "arduino": is_connected,
        "arduino_port": ard.port if is_connected else None,
        "log_file": LOG_FILE,
        "time": datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    }), 200


# ── Start Server ──────────────────────────────────────────────────
if __name__ == '__main__':
    print(f"[START] Flask server running on http://localhost:{PORT}")
    print(f"[INFO] Logs -> {LOG_FILE}")
    print(f"[INFO] Endpoints: /log (POST) | /logs (GET) | /buzzer (POST) | /status (GET)")
    app.run(host='127.0.0.1', port=PORT, debug=False)
