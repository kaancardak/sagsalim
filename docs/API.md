# Sağ Salim — API Dokümantasyonu

Tüm uç noktalar `/api` ön ekiyle sunulur. İstek ve yanıt gövdeleri **JSON**’dur
(CSV dışa aktarma hariç). Bu dokümanın etkileşimli sürümü, sunucu çalışırken
**`/api/docs`** (Swagger UI) adresinden incelenebilir.

## İçindekiler
1. Kimlik doğrulama ve roller
2. Hata biçimi
3. Auth uç noktaları
4. Cihaz (devices) uç noktaları
5. Sensör (sensors) uç noktaları
6. Alarm uç noktaları
7. Kullanıcı (users) uç noktaları — admin
8. Sağlık kontrolü
9. Gerçek zamanlı olaylar (Socket.io)

---

## 1. Kimlik doğrulama ve roller

İki kimlik mekanizması vardır:

| Mekanizma | Kullanan | Başlık |
|-----------|----------|--------|
| **JWT** (Bearer token) | Panel kullanıcıları (insan) | `Authorization: Bearer <token>` |
| **Device Token** | Mobil istemci (telefon) | `x-device-token: <token>` |

**Roller:**
- `admin` — tüm cihazları/kullanıcıları görür, rol değiştirebilir.
- `user` — yalnızca kendi cihazlarını ve onlara ait alarmları görür.

> İlk kayıt olan kullanıcı otomatik olarak `admin` olur (kolay ilk kurulum için).
> Mobil istemci tam kullanıcı girişi yapmaz; cihaza özel `device_token` ile kimliklenir.

---

## 2. Hata biçimi

Hatalar uygun HTTP durum koduyla ve şu gövdeyle döner:

```json
{ "error": "Açıklayıcı hata mesajı" }
```

Doğrulama hatalarında ek olarak `details` dizisi bulunabilir:

```json
{ "error": "Doğrulama hatası", "details": ["email zorunludur."] }
```

Sık kullanılan kodlar: `400` (geçersiz istek), `401` (kimlik yok/geçersiz),
`403` (yetki yok), `404` (bulunamadı), `409` (çakışma, örn. e‑posta kayıtlı).

---

## 3. Auth uç noktaları

### POST `/api/auth/register`
Yeni kullanıcı oluşturur. **İlk kullanıcı `admin` olur.**

İstek:
```json
{ "name": "Ayşe Yılmaz", "email": "ayse@ornek.com", "password": "gizli123" }
```
Yanıt `201`:
```json
{
  "token": "eyJhbGciOi...",
  "user": { "id": 1, "name": "Ayşe Yılmaz", "email": "ayse@ornek.com", "role": "admin" }
}
```
Hatalar: `400` (eksik/kısa parola), `409` (e‑posta kayıtlı).

### POST `/api/auth/login`
İstek:
```json
{ "email": "ayse@ornek.com", "password": "gizli123" }
```
Yanıt `200`: kayıt ile aynı biçim (`token` + `user`).
Hata: `401` (e‑posta/parola hatalı).

### GET `/api/auth/me`
Geçerli kullanıcının bilgisini döndürür. **JWT gerekir.**
Yanıt `200`:
```json
{ "user": { "id": 1, "name": "Ayşe Yılmaz", "email": "ayse@ornek.com", "role": "admin", "created_at": "..." } }
```

---

## 4. Cihaz (devices) uç noktaları
> Tümü **JWT** gerektirir. `user` yalnızca kendi cihazlarına erişir; `admin` hepsine.

### GET `/api/devices`
Kullanıcının görebileceği cihazları listeler.
```json
{ "devices": [
  { "id": 1, "user_id": 2, "name": "Babaannenin Telefonu",
    "platform": "iOS Safari", "device_token": "…", "last_seen": "2026-06-12T10:00:00.000Z",
    "created_at": "…", "owner_name": "Bakıcı Demo" }
] }
```

### POST `/api/devices`
Yeni cihaz oluşturur ve bir `device_token` üretir (telefon eşleştirmesi için).

İstek:
```json
{ "name": "Babaannenin Telefonu", "platform": "iPhone SE 2020" }
```
Yanıt `201`:
```json
{ "device": { "id": 1, "user_id": 2, "name": "Babaannenin Telefonu",
              "platform": "iPhone SE 2020", "device_token": "92d3…f1", "last_seen": null, "created_at": "…" } }
```

### GET `/api/devices/:id`
Tek cihazın bilgisini döndürür. Hatalar: `403`, `404`.

### DELETE `/api/devices/:id`
Cihazı (ve ilişkili okuma/alarm kayıtlarını) siler. Yanıt: `{ "ok": true }`.

### GET `/api/devices/:id/readings`
Zaman serisi sensör okumaları (grafik için).
Sorgu parametreleri: `from` (ms epoch), `to` (ms epoch), `limit` (varsayılan 300, en çok 2000).
```json
{ "readings": [ { "ts": 1781260000000, "svm": 9.81, "acc_x": 0.1, "acc_y": -0.2, "acc_z": 9.79, "lat": 40.98, "lng": 28.86 } ] }
```
Kayıtlar kronolojik (eskiden yeniye) sıralı döner.

### GET `/api/devices/:id/alarms`
O cihaza ait son 200 alarmı döndürür (en yeni önce).

---

## 5. Sensör (sensors) uç noktaları
> **Device Token** ile kimliklenir (`x-device-token` başlığı). Mobil istemci kullanır.

### GET `/api/sensors/device`
Mobil istemcinin eşleşmeyi doğrulaması için cihaz özetini döndürür.
```json
{ "device": { "id": 1, "name": "Babaannenin Telefonu", "platform": "iOS Safari" } }
```
Hata: `401` (token yok/geçersiz).

### POST `/api/sensors/readings`
Toplu sensör okuması gönderir; sunucu saklar, **analiz eder** ve panele canlı yayınlar.

İstek (tek pakette en fazla **200** okuma):
```json
{
  "readings": [
    { "ts": 1781260000000, "accX": 0.1, "accY": -0.2, "accZ": 9.79,
      "gyroX": 0.0, "gyroY": 0.0, "gyroZ": 0.0, "lat": 40.98, "lng": 28.86 }
  ]
}
```
- Zorunlu alanlar: `ts`, `accX`, `accY`, `accZ` (sayısal).
- Opsiyonel: `gyroX/Y/Z`, `lat`, `lng`.

Yanıt `201`:
```json
{
  "stored": 10,
  "alarms": [
    { "id": 7, "type": "FALL", "severity": "high", "message": "Düşme şüphesi: …" }
  ]
}
```
`alarms` dizisi yalnızca bu pakette **tetiklenen** alarmları içerir (çoğu zaman boş).
Hatalar: `400` (geçersiz gövde / 200 sınırı aşıldı), `401`.

---

## 6. Alarm uç noktaları
> Tümü **JWT** gerektirir. Görünürlük rol bazlıdır.

### GET `/api/alarms`
Kullanıcının yetkili olduğu cihazların alarmlarını listeler.
Sorgu parametreleri: `type` (`FALL` | `INACTIVITY` | `ANOMALY`),
`acknowledged` (`true` | `false`), `limit` (varsayılan 100, en çok 500).
```json
{ "alarms": [
  { "id": 7, "device_id": 1, "device_name": "Babaannenin Telefonu",
    "type": "FALL", "severity": "high", "message": "Düşme şüphesi: …",
    "value": 3.4, "ts": 1781260000000, "lat": 40.98, "lng": 28.86,
    "acknowledged": 0, "acknowledged_by": null, "created_at": "…" }
] }
```

### POST `/api/alarms/:id/ack`
Alarmı “görüldü” olarak işaretler (onaylayan kullanıcı kaydedilir).
Yanıt: `{ "ok": true }`. Hatalar: `403`, `404`.

### GET `/api/alarms/export.csv`
Kullanıcının yetkili olduğu tüm alarmları **CSV** olarak indirir (bonus).
`Content-Type: text/csv`. Sütunlar:
`id, device_id, device_name, type, severity, message, value, timestamp_iso, acknowledged`.

---

## 7. Kullanıcı (users) uç noktaları — yalnızca admin
> **JWT + admin rolü** gerekir; aksi halde `403`.

### GET `/api/users`
Tüm kullanıcıları ve cihaz sayılarını listeler.
```json
{ "users": [
  { "id": 1, "name": "Admin Demo", "email": "admin@sagsalim.local",
    "role": "admin", "created_at": "…", "device_count": 0 }
] }
```

### PATCH `/api/users/:id/role`
Bir kullanıcının rolünü değiştirir.
İstek: `{ "role": "admin" }` veya `{ "role": "user" }`.
Yanıt: `{ "ok": true }`. Hatalar: `400` (geçersiz rol), `404`.

---

## 8. Sağlık kontrolü

### GET `/api/health`
Kimlik gerektirmez. `{ "status": "ok", "time": 1781260000000 }`.

---

## 9. Gerçek zamanlı olaylar (Socket.io)

Panel, canlı veri için Socket.io ile bağlanır. Bağlantıda JWT zorunludur:

```js
const socket = io({ auth: { token: "<JWT>" } });
```

**İstemci → Sunucu:**
| Olay | Veri | Açıklama |
|------|------|----------|
| `subscribe` | `deviceId` (sayı) | Bir cihazın akışına abone olur (yetki kontrollü). |
| `unsubscribe` | `deviceId` | Aboneliği bırakır. |

**Sunucu → İstemci:**
| Olay | Veri | Ne zaman |
|------|------|----------|
| `subscribed` | `{ deviceId }` | Abonelik onayı. |
| `reading` | `{ deviceId, ts, svm, lat, lng }` | Her yeni okuma paketinin sonuncusu. |
| `alarm` | `{ deviceId, id, type, severity, message, value, ts, lat, lng }` | Yeni alarm üretildiğinde. |
| `device_status` | `{ deviceId, online, lastSeen }` | Cihaz veri gönderdikçe. |
| `error_msg` | `{ error }` | Yetkisiz abonelik vb. |

Yöneticiler (`admin`) ayrıca `admins` odasına katılır ve tüm cihazların `alarm` /
`device_status` olaylarını alır.
