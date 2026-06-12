process.env.USE_HTTPS = 'false';
process.env.PORT = process.env.PORT || '3999';
process.env.DB_PATH = './data/test.db';

const fs = require('fs');
try { fs.rmSync('./data/test.db', { force: true }); fs.rmSync('./data/test.db-wal', { force: true }); fs.rmSync('./data/test.db-shm', { force: true }); } catch {}

const BASE = `http://localhost:${process.env.PORT}`;
require('../src/server');

const G = 9.81;
let passed = 0, failed = 0;
function check(name, cond) {
  if (cond) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name}`); }
}
async function j(method, path, { token, deviceToken, body } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (deviceToken) headers['x-device-token'] = deviceToken;
  const res = await fetch(BASE + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  let data = null;
  const ct = res.headers.get('content-type') || '';
  data = ct.includes('application/json') ? await res.json() : await res.text();
  return { status: res.status, data };
}

(async () => {
  await new Promise((r) => setTimeout(r, 500));
  console.log('\n=== DUMAN TESTİ ===');

  // 1) Kayıt (ilk kullanıcı admin)
  const reg = await j('POST', '/api/auth/register', { body: { name: 'Test Admin', email: 'a@test.com', password: 'secret1' } });
  check('Kayıt 201 döner', reg.status === 201);
  check('İlk kullanıcı admin olur', reg.data.user && reg.data.user.role === 'admin');
  const adminToken = reg.data.token;

  // 2) Hatalı giriş 401
  const badLogin = await j('POST', '/api/auth/login', { body: { email: 'a@test.com', password: 'yanlis' } });
  check('Hatalı parola 401 döner', badLogin.status === 401);

  // 3) Token'sız erişim 401
  const noAuth = await j('GET', '/api/devices');
  check("Token'sız /devices 401 döner", noAuth.status === 401);

  // 4) Cihaz oluştur
  const dev = await j('POST', '/api/devices', { token: adminToken, body: { name: 'Test Cihaz', platform: 'iPhone SE 2020' } });
  check('Cihaz 201 döner', dev.status === 201);
  const deviceId = dev.data.device.id;
  const deviceToken = dev.data.device.device_token;
  check('device_token üretildi', !!deviceToken);

  // 5) Geçersiz cihaz token 401
  const badIngest = await j('POST', '/api/sensors/readings', { deviceToken: 'yok', body: { readings: [{ ts: Date.now(), accX: 0, accY: 0, accZ: G }] } });
  check('Geçersiz cihaz token 401 döner', badIngest.status === 401);

  // 6) Normal veri gönder
  let t = Date.now();
  const normal = [];
  for (let i = 0; i < 60; i++) { normal.push({ ts: t, accX: (Math.random()-.5)*0.3, accY: (Math.random()-.5)*0.3, accZ: G + (Math.random()-.5)*2 }); t += 100; }
  const ing = await j('POST', '/api/sensors/readings', { deviceToken, body: { readings: normal } });
  check('Normal veri 201 döner', ing.status === 201);
  check('60 okuma saklandı', ing.data.stored === 60);

  // 7) Düşme örüntüsü -> FALL alarmı
  const fall = [];
  for (let i = 0; i < 3; i++) { fall.push({ ts: t, accX: 0, accY: 0, accZ: 0.2*G }); t += 100; }
  for (let i = 0; i < 2; i++) { fall.push({ ts: t, accX: 0, accY: 0, accZ: 3.2*G }); t += 100; }
  for (let i = 0; i < 20; i++) { fall.push({ ts: t, accX: 0, accY: 0, accZ: G }); t += 100; }
  const fallRes = await j('POST', '/api/sensors/readings', { deviceToken, body: { readings: fall } });
  const gotFall = (fallRes.data.alarms || []).some((a) => a.type === 'FALL');
  check('Düşme örüntüsü FALL alarmı üretir', gotFall);

  // 8) Uzun hareketsizlik -> INACTIVITY
  let gotIdle = false;
  for (let chunk = 0; chunk < 3 && !gotIdle; chunk++) {
    const idle = [];
    for (let i = 0; i < 100; i++) { idle.push({ ts: t, accX: 0, accY: 0, accZ: G }); t += 100; }
    const idleRes = await j('POST', '/api/sensors/readings', { deviceToken, body: { readings: idle } });
    if ((idleRes.data.alarms || []).some((a) => a.type === 'INACTIVITY')) gotIdle = true;
  }
  check('Uzun hareketsizlik INACTIVITY alarmı üretir', gotIdle);

  // 9) Alarm listesi
  const alarms = await j('GET', '/api/alarms', { token: adminToken });
  check('Alarm listesi en az 1 kayıt içerir', alarms.data.alarms && alarms.data.alarms.length >= 1);

  // 10) Zaman serisi okumalar
  const readings = await j('GET', `/api/devices/${deviceId}/readings?limit=500`, { token: adminToken });
  check('Okuma listesi dolu döner', readings.data.readings && readings.data.readings.length > 0);

  // 11) CSV dışa aktarma
  const csv = await j('GET', '/api/alarms/export.csv', { token: adminToken });
  check('CSV dışa aktarma 200 döner', csv.status === 200);

  // 12) Standart kullanıcı yetki izolasyonu
  const reg2 = await j('POST', '/api/auth/register', { body: { name: 'Normal', email: 'b@test.com', password: 'secret1' } });
  check('İkinci kullanıcı user rolünde', reg2.data.user.role === 'user');
  const userToken = reg2.data.token;
  const otherDev = await j('GET', `/api/devices/${deviceId}`, { token: userToken });
  check("Başkasının cihazına erişim 403 döner", otherDev.status === 403);
  const usersAsUser = await j('GET', '/api/users', { token: userToken });
  check('Standart kullanıcı /users (admin) 403 alır', usersAsUser.status === 403);

  console.log(`\nSONUÇ: ${passed} geçti, ${failed} başarısız.`);
  process.exit(failed === 0 ? 0 : 1);
})();
