const https = require('https');
const http = require('http');

const BASE = process.argv[2] || 'https://localhost:3000';
const TOKEN = process.argv[3];
if (!TOKEN) {
  console.error('Kullanım: node test/simulate.js <BASE_URL> <DEVICE_TOKEN>');
  process.exit(1);
}
process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';

const G = 9.81;
function post(pathName, body) {
  const url = new URL(BASE + pathName);
  const lib = url.protocol === 'https:' ? https : http;
  const data = JSON.stringify(body);
  return new Promise((resolve, reject) => {
    const req = lib.request(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data), 'x-device-token': TOKEN },
    }, (res) => {
      let buf = '';
      res.on('data', (c) => (buf += c));
      res.on('end', () => resolve({ status: res.statusCode, body: buf }));
    });
    req.on('error', reject);
    req.write(data);
    req.end();
  });
}

function noise(amp) { return (Math.random() - 0.5) * amp; }
function sampleAtMagnitude(magG) {
  const m = magG * G;
  return { accX: noise(0.4), accY: noise(0.4), accZ: m };
}

async function run() {
  let t = Date.now();
  const dt = 100;
  const batch = [];
  const flush = async () => {
    if (!batch.length) return;
    const r = await post('/api/sensors/readings', { readings: batch.splice(0) });
    const j = JSON.parse(r.body);
    if (j.alarms && j.alarms.length) {
      j.alarms.forEach((a) => console.log(`  >>> ALARM: ${a.type} (${a.severity}) - ${a.message}`));
    }
  };

  console.log('1) Normal hareket (8 sn)...');
  for (let i = 0; i < 80; i++) {
    const mag = 1 + noise(0.3);
    batch.push({ ts: t, ...sampleAtMagnitude(mag) });
    t += dt;
    if (batch.length >= 10) await flush();
  }

  console.log('2) DÜŞME simülasyonu (serbest düşüş -> çarpma -> hareketsizlik)...');
  for (let i = 0; i < 3; i++) { batch.push({ ts: t, ...sampleAtMagnitude(0.2) }); t += dt; }
  for (let i = 0; i < 2; i++) { batch.push({ ts: t, ...sampleAtMagnitude(3.2) }); t += dt; }
  await flush();
  for (let i = 0; i < 20; i++) {
    batch.push({ ts: t, accX: noise(0.05), accY: noise(0.05), accZ: G });
    t += dt;
    if (batch.length >= 10) await flush();
  }
  await flush();

  console.log('3) Uzun hareketsizlik (22 sn, neredeyse sabit)...');
  for (let i = 0; i < 220; i++) {
    batch.push({ ts: t, accX: noise(0.03), accY: noise(0.03), accZ: G });
    t += dt;
    if (batch.length >= 10) await flush();
  }
  await flush();

  console.log('\nSimülasyon tamamlandı. Paneli kontrol edin (alarmlar görünmeli).');
}

run().catch((e) => { console.error('Hata:', e.message); process.exit(1); });
