// ============================================================
//  Driver Surveillance System - Arduino Buzzer Controller
//  Wiring:
//    Buzzer POSITIVE (+) → Pin 8
//    Buzzer NEGATIVE (-) → GND
//
//  Commands received from PC via Serial (9600 baud):
//    "ALARM"  → Start beeping buzzer
//    "STOP"   → Stop buzzer immediately
// ============================================================

const int BUZZER_PIN = 8;  // <-- Pin 8 = Buzzer Positive (+)

bool alarmActive = false;

void setup() {
  Serial.begin(9600);           // Talk to PC at 9600 baud
  pinMode(BUZZER_PIN, OUTPUT);
  noTone(BUZZER_PIN);           // Ensure buzzer is silent on startup
  Serial.println("Arduino Ready - Waiting for commands...");
}

void loop() {
  // Check if PC sent a command over Serial
  if (Serial.available() > 0) {
    String command = Serial.readStringUntil('\n');
    command.trim();  // Remove whitespace/newlines

    if (command == "ALARM") {
      alarmActive = true;
      Serial.println("ALARM ON - Buzzer beeping on Pin 8");
    } else if (command == "STOP") {
      alarmActive = false;
      noTone(BUZZER_PIN);       // Silence buzzer immediately
      Serial.println("ALARM OFF - Buzzer stopped");
    }
  }

  // If alarm is active, beep the buzzer in an urgent pattern
  if (alarmActive) {
    // HIGH pitch beep - 1000Hz for 200ms
    tone(BUZZER_PIN, 1000);
    delay(200);
    // Brief silence - 100ms
    noTone(BUZZER_PIN);
    delay(100);
    // HIGH pitch beep again - 1000Hz for 200ms
    tone(BUZZER_PIN, 1000);
    delay(200);
    // Longer silence - 400ms
    noTone(BUZZER_PIN);
    delay(400);
  }
}
