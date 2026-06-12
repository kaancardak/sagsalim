const $ = (id) => document.getElementById(id);
const G = 9.81;

// --- Eşleştirme jetonu ---
const params = new URLSearchParams(location.search);
let deviceToken = params.get('token') || localStorage.getItem('ss_device_token') || '';
if (deviceToken) localStorage.setItem('ss_device_token', deviceToken);

// --- Durum ---
let running = false;
let simMode = false;
let buffer = [];
let sentCount = 0;
let lastSvm = 0;
let lastPos = { lat: null, lng: null };
let sampleTimer = null, sendTimer = null, simTimer = null, geoWatch = null;

// =====================================================================
// Başlangıç: cihazı doğrula
// =====================================================================
(async function init() {
  $('btn-start').onclick = start;
  $('btn-stop').onclick = stop;
  $('btn-sim').onclick = startSim;

  if (!deviceToken) {
    showMsg('Eşleştirme jetonu bulunamadı. Panelden “Cihaz Ekle” ile bir bağlantı oluşturun.', 'err');
    $('btn-start').disabled = true;
    return;
  }
  const res = await fetch('/api/sensors/device', { headers: { 'x-device-token': deviceToken } });
  if (!res.ok) {
    showMsg('Cihaz doğrulanamadı. Jeton geçersiz olabilir.', 'err');
    $('btn-start').disabled = true;
    return;
  }
  const data = await res.json();
  $('device-name').textContent = data.device.name + (data.device.platform ? ' · ' + data.device.platform : '');
  log('Cihaz eşleşti: ' + data.device.name);
})();

// =====================================================================
// İzlemeyi başlat (gerçek sensörler)
// =====================================================================
async function start() {
  try {
    if (typeof DeviceMotionEvent !== 'undefined' &&
        typeof DeviceMotionEvent.requestPermission === 'function') {
      const perm = await DeviceMotionEvent.requestPermission();
      if (perm !== 'granted') {
        showMsg('Hareket sensörü izni verilmedi. Ayarlar > Safari > Hareket ve Yön Erişimi’ni açın.', 'err');
        return;
      }
    }
  } catch (e) {
    showMsg('Hareket sensörüne erişilemedi (HTTPS gerekli olabilir).', 'warn');
  }

  if ('geolocation' in navigator) {
    geoWatch = navigator.geolocation.watchPosition(
      (p) => { lastPos = { lat: p.coords.latitude, lng: p.coords.longitude };
               $('r-gps').textContent = '✓'; },
      () => { $('r-gps').textContent = '—'; log('Konum izni yok/erişilemedi.'); },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 10000 }
    );
  }

  window.addEventListener('devicemotion', onMotion);
  running = true; simMode = false;
  setLive();
  startSenders();
  clearMsg();
  log('İzleme başladı (gerçek sensörler).');
}

function onMotion(e) {
  const a = e.accelerationIncludingGravity || e.acceleration;
  if (!a || a.x == null) return;
  const svm = Math.sqrt((a.x || 0) ** 2 + (a.y || 0) ** 2 + (a.z || 0) ** 2);
  pushSample(a.x || 0, a.y || 0, a.z || 0, svm);
}

// =====================================================================
// Sensörsüz demo (simülasyon) — jüri demosu güvenlik ağı
// =====================================================================
function startSim() {
  simMode = true; running = true;
  setLive('SİMÜLASYON');
  log('Simülasyon modu: normal → düşme → hareketsizlik örüntüsü üretilecek.');
  let phase = 0, t = 0;
  simTimer = setInterval(() => {
    t++;
    let ax = 0, ay = 0, az = G;
    if (phase === 0) { // normal hareket (15 sn)
      ax = (Math.random() - .5) * 2; ay = (Math.random() - .5) * 2; az = G + (Math.random() - .5) * 3;
      if (t > 150) { phase = 1; t = 0; log('↓ Serbest düşüş simüle ediliyor…'); }
    } else if (phase === 1) { // serbest düşüş (0.3 sn)
      az = 0.2 * G;
      if (t > 3) { phase = 2; t = 0; log('💥 Çarpma simüle ediliyor…'); }
    } else if (phase === 2) { // çarpma (0.2 sn)
      az = 3.4 * G; ax = 2 * G;
      if (t > 2) { phase = 3; t = 0; log('… Hareketsizlik simüle ediliyor (düşme tetiklenmeli).'); }
    } else { // hareketsizlik
      az = G + (Math.random() - .5) * 0.1;
      if (t > 250) { phase = 0; t = 0; log('Normale dönülüyor.'); }
    }
    const svm = Math.sqrt(ax * ax + ay * ay + az * az);
    pushSample(ax, ay, az, svm);
  }, 100);
  startSenders();
  $('btn-sim').classList.add('hidden');
  clearMsg();
}

// =====================================================================
// Örnekleme + gönderme
// =====================================================================
function pushSample(ax, ay, az, svm) {
  lastSvm = svm;
  buffer.push({
    ts: Date.now(),
    accX: round(ax), accY: round(ay), accZ: round(az),
    lat: lastPos.lat, lng: lastPos.lng,
  });
  $('r-svm').textContent = svm.toFixed(2);
  $('r-buffer').textContent = buffer.length;
}

function startSenders() {
  $('btn-start').classList.add('hidden');
  $('btn-stop').classList.remove('hidden');
  sendTimer = setInterval(flush, 1000);
}

async function flush() {
  if (!buffer.length) return;
  const batch = buffer.slice(0, 200);
  try {
    const res = await fetch('/api/sensors/readings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-device-token': deviceToken },
      body: JSON.stringify({ readings: batch }),
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const data = await res.json();
    buffer = buffer.slice(batch.length);
    sentCount += batch.length;
    $('r-sent').textContent = sentCount;
    $('r-buffer').textContent = buffer.length;
    if (data.alarms && data.alarms.length) {
      data.alarms.forEach((a) => {
        log('⚠ ALARM: ' + a.type + ' — ' + a.message);
        flashAlarm(a);
      });
    }
  } catch (e) {
    log('Ağ hatası, ' + buffer.length + ' okuma tamponda bekliyor…');
    $('r-buffer').textContent = buffer.length;
  }
}

function stop() {
  running = false;
  window.removeEventListener('devicemotion', onMotion);
  if (sendTimer) clearInterval(sendTimer);
  if (simTimer) clearInterval(simTimer);
  if (geoWatch != null && navigator.geolocation) navigator.geolocation.clearWatch(geoWatch);
  flush();
  setPaused();
  $('btn-stop').classList.add('hidden');
  $('btn-start').classList.remove('hidden');
  $('btn-sim').classList.remove('hidden');
  log('İzleme durduruldu.');
}

// =====================================================================
// Durum kartı görünümü
// =====================================================================
function setLive(label) {
  const s = $('m-status');
  s.className = 'm-status live';
  $('ms-label').textContent = label || 'İZLENİYOR';
  $('ms-big').textContent = 'Aktif';
  $('ms-sub').textContent = 'Sensör verisi gönderiliyor.';
}
function setPaused() {
  const s = $('m-status');
  s.className = 'm-status paused';
  $('ms-label').textContent = 'DURDURULDU';
  $('ms-big').textContent = 'Beklemede';
  $('ms-sub').textContent = 'İzleme durduruldu.';
}
function flashAlarm(a) {
  const s = $('m-status');
  s.className = 'm-status';
  s.style.background = a.type === 'FALL'
    ? 'linear-gradient(160deg,#d6453f,#a32a25)'
    : 'linear-gradient(160deg,#d99411,#8a5d06)';
  $('ms-label').textContent = 'ALARM';
  $('ms-big').textContent = a.type === 'FALL' ? 'Düşme şüphesi' : 'Uyarı';
  $('ms-sub').textContent = a.message || '';
  setTimeout(() => { if (running) setLive(simMode ? 'SİMÜLASYON' : 'İZLENİYOR'); }, 5000);
}

// --- yardımcılar ---
function round(v) { return Math.round(v * 1000) / 1000; }
function showMsg(t, type) { $('msg').innerHTML = `<div class="m-msg ${type}">${t}</div>`; }
function clearMsg() { $('msg').innerHTML = ''; }
function log(t) {
  const el = $('log');
  const line = document.createElement('div');
  line.textContent = new Date().toLocaleTimeString('tr-TR') + '  ' + t;
  el.insertBefore(line, el.firstChild);
  while (el.children.length > 50) el.removeChild(el.lastChild);
}
