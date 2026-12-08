/*
 * gpsxebus - ESP32 GPS + MQTT Telemetry Sender
 * -------------------------------------------------
 * Gửi tọa độ GPS, tốc độ và thông tin xe buýt từ ESP32 lên web gpsxebus
 * thông qua MQTT Broker (EMQX / HiveMQ / Mosquitto) — theo dõi/debug được bằng MQTTX.
 *
 * Thư viện cần cài trong Arduino IDE (Library Manager):
 *   1. PubSubClient (by Nick O'Leary)
 *   2. ArduinoJson (by Benoit Blanchon, v6 hoặc v7)
 *   3. TinyGPSPlus (by Mikal Hart) - nếu dùng module GPS thật (NEO-6M / NEO-8M)
 *
 * Sơ đồ nối dây GPS NEO-6M với ESP32 (khi bật USE_REAL_GPS = true):
 *   - GPS VCC -> 3.3V hoặc 5V (tùy module)
 *   - GPS GND -> GND
 *   - GPS TX  -> ESP32 GPIO 16 (RX2)
 *   - GPS RX  -> ESP32 GPIO 17 (TX2)
 */

#include <WiFi.h>
#include <PubSubClient.h>
#include <ArduinoJson.h>
#include <TinyGPS++.h>

// ===================== CẤU HÌNH NGƯỜI DÙNG =====================
const char* WIFI_SSID     = "TEN_WIFI_CUA_BAN";
const char* WIFI_PASSWORD = "MAT_KHAU_WIFI";

// Broker mặc định khớp với cấu hình trên web gpsxebus & MQTTX
const char* MQTT_BROKER   = "broker.emqx.io";
const int   MQTT_PORT     = 1883;              // ESP32 dùng TCP 1883; Web/MQTTX dùng WSS 8084
const char* MQTT_USER     = "";                // Để trống nếu dùng public broker
const char* MQTT_PASS     = "";
const char* MQTT_TOPIC    = "danabus/telemetry/bus-05";

// Thông tin xe buýt gắn thiết bị ESP32
const char* BUS_ID        = "bus-05";
const char* ROUTE_ID      = "05";
const char* BUS_PLATE     = "43B-028.45";
const char* BUS_COLOR     = "Vàng - Xanh DanaBus";
const char* DRIVER_NAME   = "Nguyễn Văn Hùng";

// Đặt true nếu đã gắn module GPS NEO-6M/8M; false để test chạy giả lập dọc Cầu Rồng - Võ Văn Kiệt
#define USE_REAL_GPS false
#define GPS_RX_PIN 16
#define GPS_TX_PIN 17
// ================================================================

WiFiClient espClient;
PubSubClient mqttClient(espClient);
TinyGPSPlus gps;
HardwareSerial gpsSerial(2);

unsigned long lastSendMs = 0;
const unsigned long SEND_INTERVAL_MS = 2000; // Gửi mỗi 2 giây

// Điểm mẫu dọc tuyến 05 (Cầu Rồng -> Công viên Biển Đông) dùng khi USE_REAL_GPS = false
const float DEMO_POINTS[][3] = {
  {16.068610, 108.223699, 32.0}, // Chợ Hàn - Trần Phú
  {16.064800, 108.223750, 35.5}, // Đường Bạch Đằng
  {16.061000, 108.223803, 38.0}, // Cầu Rồng (Bờ Tây)
  {16.061180, 108.229300, 42.0}, // Giữa Cầu Rồng
  {16.061345, 108.234771, 37.5}, // Võ Văn Kiệt - Sơn Trà
  {16.065700, 108.241500, 34.0}, // Ngã ba Hồ Nghinh - Võ Văn Kiệt
  {16.070168, 108.245336, 18.0}  // Công viên Biển Đông
};
const int DEMO_COUNT = sizeof(DEMO_POINTS) / sizeof(DEMO_POINTS[0]);
int demoIdx = 0;

void connectWiFi() {
  if (WiFi.status() == WL_CONNECTED) return;
  Serial.printf("Đang kết nối WiFi: %s", WIFI_SSID);
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  while (WiFi.status() != WL_CONNECTED) {
    delay(500);
    Serial.print(".");
  }
  Serial.printf("\nĐã kết nối WiFi! IP: %s\n", WiFi.localIP().toString().c_str());
}

void connectMQTT() {
  while (!mqttClient.connected()) {
    String clientId = String("esp32-") + BUS_ID + "-" + String(random(0xffff), HEX);
    Serial.printf("Đang kết nối MQTT broker %s:%d...\n", MQTT_BROKER, MQTT_PORT);

    bool ok = (strlen(MQTT_USER) > 0)
      ? mqttClient.connect(clientId.c_str(), MQTT_USER, MQTT_PASS)
      : mqttClient.connect(clientId.c_str());

    if (ok) {
      Serial.println("Kết nối MQTT thành công!");
    } else {
      Serial.printf("Thất bại (rc=%d), thử lại sau 3s...\n", mqttClient.state());
      delay(3000);
    }
  }
}

void publishTelemetry(double lat, double lng, double speedKmh, double headingDeg) {
  StaticJsonDocument<384> doc;
  doc["busId"] = BUS_ID;
  doc["routeId"] = ROUTE_ID;
  doc["lat"] = lat;
  doc["lng"] = lng;
  doc["speed"] = round(speedKmh * 10.0) / 10.0;
  doc["heading"] = round(headingDeg);
  doc["plate"] = BUS_PLATE;
  doc["color"] = BUS_COLOR;
  doc["driverName"] = DRIVER_NAME;

  char payload[384];
  size_t len = serializeJson(doc, payload);

  if (mqttClient.publish(MQTT_TOPIC, payload, len)) {
    Serial.printf("Đã gửi [%s]: %s\n", MQTT_TOPIC, payload);
  } else {
    Serial.println("Gửi MQTT thất bại!");
  }
}

void setup() {
  Serial.begin(115200);
  if (USE_REAL_GPS) {
    gpsSerial.begin(9600, SERIAL_8N1, GPS_RX_PIN, GPS_TX_PIN);
  }
  connectWiFi();
  mqttClient.setServer(MQTT_BROKER, MQTT_PORT);
  mqttClient.setBufferSize(512);
}

void loop() {
  connectWiFi();
  if (!mqttClient.connected()) {
    connectMQTT();
  }
  mqttClient.loop();

  if (USE_REAL_GPS) {
    while (gpsSerial.available() > 0) {
      gps.encode(gpsSerial.read());
    }
  }

  unsigned long now = millis();
  if (now - lastSendMs >= SEND_INTERVAL_MS) {
    lastSendMs = now;

    if (USE_REAL_GPS) {
      if (gps.location.isValid()) {
        double speed = gps.speed.isValid() ? gps.speed.kmph() : 0.0;
        double heading = gps.course.isValid() ? gps.course.deg() : 0.0;
        publishTelemetry(gps.location.lat(), gps.location.lng(), speed, heading);
      } else {
        Serial.println("Đang chờ tín hiệu vệ tinh GPS...");
      }
    } else {
      double lat = DEMO_POINTS[demoIdx][0];
      double lng = DEMO_POINTS[demoIdx][1];
      double speed = DEMO_POINTS[demoIdx][2];
      publishTelemetry(lat, lng, speed, 90.0);
      demoIdx = (demoIdx + 1) % DEMO_COUNT;
    }
  }
}
