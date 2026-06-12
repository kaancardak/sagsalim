# Sağ Salim — Mobil Güvenlik ve Davranış Analizi Platformu

> **Senaryo 2 — Düşme ve Hareketsizlik Tespiti**
> Node.js ile Web Programlama dönem projesi.
> *Sevdikleriniz her an güvende.*

**Sağ Salim**, yalnız yaşayan ya da bakıma muhtaç bireylerin (özellikle yaşlıların)
telefonundaki hareket sensörü ve konum verisini kullanarak **düşme** ve **uzun süreli
hareketsizlik** durumlarını gerçek zamanlı tespit eder, bakıcıya/aile yakınına anında
alarm gönderir.

İzlenen kişinin telefonu (örn. **iPhone SE 2020**) bir web istemcisi üzerinden sensör
verisi gönderir; bakıcı, bir bilgisayardaki (örn. **MacBook Air M2**) web panelinden
durumu canlı izler.

---

## İçindekiler
1. Mimari özet
2. Gereksinimler
3. Kurulum
4. Çalıştırma
5. Telefonu (mobil istemci) bağlama
6. Demo / sunum için (telefonsuz)
7. Varsayılan hesaplar
8. Proje yapısı
9. Sık karşılaşılan sorunlar

---

## 1. Mimari özet

```
   [ Telefon / Mobil İstemci ]                 [ Bilgisayar / Web Paneli ]
   DeviceMotion + Geolocation                  Canlı grafik + harita + alarm
            │                                            ▲
            │  HTTPS, 1 sn'lik paketler                  │  Socket.io (WebSocket)
            │  POST /api/sensors/readings                │  canlı veri & alarm
            ▼                                            │
   ┌─────────────────────────── Node.js Sunucu ───────────────────────────┐
   │  Express (REST API)  ·  JWT kimlik doğrulama (admin/user rolleri)     │
   │  Analiz motoru (3 dedektör)  ·  Socket.io  ·  SQLite (better-sqlite3) │
   └───────────────────────────────────────────────────────────────────────┘
```

- **Veri yolu:** Mobil istemci REST ile veri **gönderir** (ingestion); panel WebSocket ile
  veriyi **dinler**. Bu ayrım, yüksek frekanslı sensör akışını panel bağlantısından bağımsız kılar.
- **Analiz:** Her okuma üç bağımsız dedektörden geçer — Düşme (durum makinesi),
  Hareketsizlik (kayan pencere), İstatistiksel Anomali (çevrimiçi z-skoru).
- **Neden HTTPS?** iOS Safari, hareket sensörü (DeviceMotion) ve konum iznini yalnızca
  güvenli bağlamda (HTTPS) verir. Proje açılışta kendinden imzalı bir sertifika üretir.

---

## 2. Gereksinimler

- **Node.js 18+** (18, 20 veya 22 önerilir). Kontrol: `node -v`
- Aynı yerel ağa (Wi‑Fi) bağlı bir **telefon** (iOS Safari veya Android Chrome) — gerçek demo için.
- Telefon olmadan da çalışır: dahili **simülasyon** modu vardır (bkz. bölüm 6).

> Veritabanı için ek kurulum gerekmez. **SQLite** kullanılır ve dosya tabanlıdır
> (`data/sagsalim.db`). `better-sqlite3` paketi `npm install` sırasında otomatik derlenir.

---

## 3. Kurulum

```bash
# 1) Bağımlılıkları yükleyin
npm install

# 2) Örnek veritabanını oluşturun (demo kullanıcı + cihaz)
npm run seed
```

`npm run seed` çıktısında bir **cihaz eşleştirme linki** ve **device token** görürsünüz;
telefonu hızlıca bağlamak için bunu kullanabilirsiniz (panelden de oluşturulabilir).

---

## 4. Çalıştırma

```bash
npm start
```

Açılışta terminalde şuna benzer satırlar görürsünüz:

```
 Sağ Salim platformu çalışıyor
  Panel  (Mac):     https://localhost:3000
  Telefon (LAN):    https://192.168.1.34:3000/mobile.html
  API Docs:         https://localhost:3000/api/docs
```

- **Panel:** Bilgisayarda `https://localhost:3000` adresini açın.
  Sertifika kendinden imzalı olduğu için tarayıcı bir **güvenlik uyarısı** gösterir;
  *“Gelişmiş → Yine de devam et”* deyin (yalnızca yerel ağda çalıştığınız için güvenlidir).
- İlk açılışta **Kayıt Ol** ile bir hesap oluşturun (ilk kullanıcı otomatik **yönetici** olur),
  veya seed ile gelen demo hesapla **giriş** yapın.

> **İpucu (geliştirme):** Otomatik yeniden başlatma için `npm run dev` (nodemon).
> **HTTP ile çalıştırma (sensörsüz test):** `USE_HTTPS=false npm start`
> — bu modda iOS sensör izni vermez, yalnızca panel/simülasyon testi içindir.

---

## 5. Telefonu (mobil istemci) bağlama

1. Panelde sol üstten **“+ Ekle”** ile bir cihaz oluşturun (örn. *“Babaannenin Telefonu”*).
2. Açılan pencerede bir **eşleştirme adresi** görünür:
   `https://<MAC-IP>:3000/mobile.html?token=...`
3. Bu adresi telefonun **Safari** tarayıcısında açın.
   (Aynı Wi‑Fi ağında olmalısınız. `<MAC-IP>` adresi sunucu açılış çıktısında yazar.)
4. Sertifika uyarısını geçin → **“İzlemeyi Başlat”** → **hareket** ve **konum** izinlerini verin.
5. Telefon artık ~10 Hz örnekleme ile saniyede bir veri gönderir. Panelde canlı grafik,
   konum ve (varsa) alarmlar anında belirir.

> **Önemli:** `localhost` yerine Mac’in **LAN IP** adresini kullanın; aksi halde telefon
> kendine bağlanmaya çalışır.

### Alternatif: İnternet üzerinden (ngrok)
Aynı ağda değilseniz veya sertifika sorununu atlamak isterseniz:
```bash
npx ngrok http https://localhost:3000
```
ngrok’un verdiği `https://...ngrok...` adresini telefonda açın
(`/mobile.html?token=...` ekleyerek).

---

## 6. Demo / sunum için (telefonsuz)

Jüri sunumunda telefon kullanamazsanız iki yedek yol vardır:

**A) Tarayıcı içi simülasyon (en kolay):**
Mobil sayfada (`/mobile.html?token=...`) **“Sensörsüz Demo (simülasyon)”** düğmesine basın.
İstemci; normal hareket → düşme → hareketsizlik örüntüsünü otomatik üretir, panelde alarmlar belirir.

**B) Komut satırı simülatörü:**
```bash
node test/simulate.js https://localhost:3000 <DEVICE_TOKEN>
```
Sentetik veri gönderir; **FALL** ve **INACTIVITY** alarmlarının üretilmesini bekleyin.

**Otomatik testler (smoke test):**
```bash
npm test
```
17 uçtan uca testin tümü geçmelidir (kayıt, giriş, yetkilendirme, veri alımı,
3 alarm türü, CSV dışa aktarma, rol izolasyonu).

---

## 7. Varsayılan hesaplar (seed sonrası)

| Rol | E‑posta | Parola |
|-----|---------|--------|
| Yönetici (admin) | `admin@sagsalim.local` | `admin123` |
| Bakıcı (user)    | `bakici@sagsalim.local` | `user123` |

- **Yönetici:** tüm cihazları ve kullanıcıları görür, rol değiştirebilir.
- **Bakıcı:** yalnızca kendi cihazlarını görür.

---

## 8. Proje yapısı

```
sagsalim/
├── src/
│   ├── server.js              # Giriş noktası: Express + HTTP(S) + Socket.io
│   ├── config.js              # Yapılandırma + analiz eşik değerleri
│   ├── db/
│   │   ├── database.js        # SQLite bağlantısı + şema
│   │   └── seed.js            # Demo veri
│   ├── middleware/            # auth (JWT), doğrulama, hata yönetimi
│   ├── routes/                # auth, devices, sensors, alarms, users
│   ├── services/
│   │   ├── analysis.service.js  # 3 dedektör (projenin kalbi)
│   │   └── realtime.service.js  # Socket.io katmanı
│   └── utils/cert.js          # Kendinden imzalı sertifika
├── public/                    # Web paneli + mobil istemci (statik)
│   ├── login.html, dashboard.html, mobile.html
│   ├── css/styles.css
│   └── js/                    # api, login, dashboard, mobile
├── docs/
│   ├── openapi.json           # Swagger/OpenAPI tanımı (/api/docs)
│   └── API.md                 # Ayrıntılı API dokümantasyonu
├── test/
│   ├── smoke.test.js          # Uçtan uca testler (npm test)
│   └── simulate.js            # Telefonsuz demo simülatörü
├── Dockerfile, docker-compose.yml
└── package.json
```

Ayrıntılı API dökümanı için **`docs/API.md`** dosyasına veya çalışırken
**`/api/docs`** (Swagger UI) adresine bakın.

---

## 9. Sık karşılaşılan sorunlar

- **“Bu bağlantı güvenli değil” uyarısı:** Beklenen durumdur (kendinden imzalı sertifika).
  *Gelişmiş → Yine de devam et* deyin.
- **Telefonda sensör izni çıkmıyor:** Adresin **HTTPS** olduğundan ve sayfayı **Safari**’de
  açtığınızdan emin olun. iOS, hareket sensörünü yalnızca güvenli bağlamda verir.
- **Telefon panele bağlanamıyor:** Telefon ve bilgisayar **aynı Wi‑Fi**’de mi? Adreste
  `localhost` yerine **LAN IP** kullandınız mı? Güvenlik duvarı 3000 portunu engelliyor olabilir.
- **`better-sqlite3` kurulum hatası:** `npm install` öncesi Node sürümünüzü güncelleyin
  (18+). Apple Silicon’da hazır ikili dosya (prebuilt) sorunsuz kurulur.
- **Port 3000 dolu:** `PORT=4000 npm start` ile farklı port kullanın.

---

*Bu proje eğitim amaçlıdır; gerçek bir tıbbi/acil durum sistemi yerine geçmez.*
