Auth.require();

const $ = (id) => document.getElementById(id);
const G = 9.81;

// --- Durum (state) ---
let devices = [];
let current = null;
let chart = null;
let map = null, marker = null;
let socket = null;
let rateCounter = 0;
let alarmCount = 0;
let statusTimer = null;

L.Icon.Default.imagePath = 'vendor/leaflet/images/';

// =====================================================================
// Başlangıç
// =====================================================================
(function init() {
  const u = Auth.user || {};
  $('who-name').textContent = u.name || '—';
  $('who-role').textContent = u.role === 'admin' ? 'Yönetici' : 'Kullanıcı';
  if (u.role === 'admin') $('btn-users').style.display = '';

  $('btn-logout').onclick = () => { Auth.clear(); location.href = 'login.html'; };
  $('btn-add').onclick = openAddDevice;
  $('btn-users').onclick = openUsers;
  $('users-close').onclick = () => $('users-modal').classList.add('hidden');
  $('btn-csv').onclick = downloadCsv;

  initChart();
  connectSocket();
  loadDevices();

  setInterval(() => {
    $('m-rate').textContent = current ? rateCounter : '—';
    rateCounter = 0;
  }, 1000);
})();

// =====================================================================
// Socket.io — gerçek zamanlı katman
// =====================================================================
function connectSocket() {
  socket = io({ auth: { token: Auth.token } });

  socket.on('connect', () => setConn(true));
  socket.on('disconnect', () => setConn(false));
  socket.on('connect_error', () => setConn(false));

  socket.on('reading', (r) => {
    if (!current || r.deviceId !== current.id) return;
    rateCounter++;
    pushReading(r);
  });

  socket.on('alarm', (a) => {
    if (current && a.deviceId === current.id) {
      prependAlarm(a, true);
      alarmCount++;
      $('m-alarms').textContent = alarmCount;
      flashStatus(a);
    }
    refreshDeviceBadge(a.deviceId);
  });

  socket.on('device_status', (s) => {
    if (current && s.deviceId === current.id && s.lastSeen) {
      $('m-last').textContent = fmtTime(s.lastSeen);
    }
  });
}

function setConn(ok) {
  $('conn').innerHTML = ok
    ? '<span class="dot dot-on"></span> Gerçek zamanlı bağlı'
    : '<span class="dot dot-off"></span> Bağlantı yok';
}

// =====================================================================
// Cihaz listesi
// =====================================================================
async function loadDevices() {
  const res = await api('GET', '/devices');
  if (!res.ok) return;
  devices = res.data.devices;
  renderDevices();
  if (devices.length && !current) selectDevice(devices[0]);
  else if (!devices.length) {
    $('device-list').innerHTML =
      '<div class="empty"><span class="e-ico">📱</span>Henüz cihaz yok.<br>“+ Ekle” ile başlayın.</div>';
  }
}

function renderDevices() {
  const list = $('device-list');
  list.innerHTML = '';
  devices.forEach((d) => {
    const el = document.createElement('button');
    el.className = 'device-item' + (current && current.id === d.id ? ' active' : '');
    el.innerHTML = `
      <div class="di-top">
        <span class="di-name">${esc(d.name)}</span>
        <span class="dot ${d.last_seen ? 'dot-on' : 'dot-off'}"></span>
      </div>
      <span class="di-meta">${d.owner_name ? esc(d.owner_name) + ' · ' : ''}${d.last_seen ? timeAgo(d.last_seen) : 'hiç bağlanmadı'}</span>`;
    el.onclick = () => selectDevice(d);
    list.appendChild(el);
  });
}

function refreshDeviceBadge() { }

// =====================================================================
// Cihaz seçimi
// =====================================================================
async function selectDevice(d) {
  if (socket && current) socket.emit('unsubscribe', current.id);
  current = d;
  alarmCount = 0;
  renderDevices();
  $('status-device').textContent = d.name;

  if (socket) socket.emit('subscribe', d.id);

  resetStatus();
  resetChart();
  await loadReadings(d.id);
  await loadAlarms(d.id);
  $('m-last').textContent = d.last_seen ? fmtTime(new Date(d.last_seen).getTime()) : '—';
}

async function loadReadings(deviceId) {
  const res = await api('GET', `/devices/${deviceId}/readings?limit=300`);
  if (!res.ok) return;
  const rows = res.data.readings;
  const labels = rows.map((r) => fmtTime(r.ts));
  const data = rows.map((r) => Number(r.svm.toFixed(2)));
  chart.data.labels = labels.slice(-120);
  chart.data.datasets[0].data = data.slice(-120);
  chart.update('none');
  if (rows.length) {
    const last = rows[rows.length - 1];
    $('m-svm').textContent = last.svm.toFixed(2);
    if (last.lat != null && last.lng != null) updateMap(last.lat, last.lng);
  }
}

async function loadAlarms(deviceId) {
  const res = await api('GET', `/devices/${deviceId}/alarms`);
  if (!res.ok) return;
  const alarms = res.data.alarms;
  alarmCount = alarms.length;
  $('m-alarms').textContent = alarmCount;
  const list = $('alarm-list');
  if (!alarms.length) {
    list.innerHTML = '<div class="empty"><span class="e-ico">🔔</span>Bu cihaz için henüz alarm yok.</div>';
    return;
  }
  list.innerHTML = '';
  alarms.forEach((a) => prependAlarm(a, false, true));
  const newest = alarms[0];
  if (Date.now() - newest.ts < 30000) flashStatus(newest);
}

// =====================================================================
// Canlı okuma -> grafik + metrikler
// =====================================================================
function pushReading(r) {
  $('m-svm').textContent = r.svm.toFixed(2);
  chart.data.labels.push(fmtTime(r.ts));
  chart.data.datasets[0].data.push(Number(r.svm.toFixed(2)));
  if (chart.data.labels.length > 120) {
    chart.data.labels.shift();
    chart.data.datasets[0].data.shift();
  }
  chart.update('none');
  if (r.lat != null && r.lng != null) updateMap(r.lat, r.lng);
}

// =====================================================================
// Durum kartı (güvende / hareketsiz / düşme)
// =====================================================================
function resetStatus() {
  setStatus('safe', '🛡️', 'Güvende', 'Anormal bir durum tespit edilmedi.');
}
function setStatus(state, ico, title, sub) {
  const card = $('status-card');
  card.className = 'card status-card status-state-' + state;
  $('status-ico').textContent = ico;
  $('status-title').textContent = title;
  $('status-sub').textContent = sub;
  $('status-ring').classList.toggle('pulse', state === 'safe');
}
function flashStatus(a) {
  if (statusTimer) clearTimeout(statusTimer);
  if (a.type === 'FALL') {
    setStatus('danger', '🚨', 'Düşme şüphesi!', a.message || 'Acil kontrol gerekebilir.');
  } else if (a.type === 'INACTIVITY') {
    setStatus('warn', '⏳', 'Uzun hareketsizlik', a.message || 'Uzun süredir hareket yok.');
  } else {
    setStatus('warn', '📈', 'Olağandışı hareket', a.message || 'İstatistiksel anomali.');
  }
  statusTimer = setTimeout(resetStatus, 30000);
}

// =====================================================================
// Alarm akışı
// =====================================================================
function prependAlarm(a, fresh, append) {
  const list = $('alarm-list');
  const empty = list.querySelector('.empty');
  if (empty) list.innerHTML = '';
  const labels = { FALL: 'Düşme', INACTIVITY: 'Hareketsizlik', ANOMALY: 'Anomali' };
  const icos = { FALL: '🚨', INACTIVITY: '⏳', ANOMALY: '📈' };
  const sev = { high: 'badge-danger', medium: 'badge-warn', low: 'badge-anom' };
  const el = document.createElement('div');
  el.className = 'alarm-item' + (fresh ? ' fresh' : '');
  el.innerHTML = `
    <div class="alarm-ico t-${a.type}">${icos[a.type] || '🔔'}</div>
    <div class="alarm-main">
      <div class="a-msg">${esc(a.message || labels[a.type] || a.type)}</div>
      <div class="a-meta">
        <span class="badge ${sev[a.severity] || 'badge-muted'}">${labels[a.type] || a.type}</span>
        · ${fmtDateTime(a.ts)} ${a.value != null ? '· değer: ' + a.value : ''}
      </div>
    </div>
    <div class="alarm-ack">
      ${a.acknowledged ? '<span class="badge badge-safe">görüldü</span>'
                       : `<button class="btn btn-ghost btn-sm" data-ack="${a.id}">Gördüm</button>`}
    </div>`;
  if (append) list.appendChild(el); else list.insertBefore(el, list.firstChild);
  const ackBtn = el.querySelector('[data-ack]');
  if (ackBtn) ackBtn.onclick = () => ackAlarm(a.id, ackBtn);
}

async function ackAlarm(id, btn) {
  btn.disabled = true;
  const res = await api('POST', `/alarms/${id}/ack`);
  if (res.ok) {
    btn.outerHTML = '<span class="badge badge-safe">görüldü</span>';
  } else { btn.disabled = false; }
}

// =====================================================================
// Grafik (Chart.js)
// =====================================================================
function initChart() {
  const ctx = $('chart').getContext('2d');
  const grad = ctx.createLinearGradient(0, 0, 0, 240);
  grad.addColorStop(0, 'rgba(21,128,141,.25)');
  grad.addColorStop(1, 'rgba(21,128,141,0)');
  chart = new Chart(ctx, {
    type: 'line',
    data: { labels: [], datasets: [{
      label: 'SVM (m/s²)', data: [],
      borderColor: '#15808d', backgroundColor: grad,
      borderWidth: 2, pointRadius: 0, tension: .3, fill: true,
    }] },
    options: {
      responsive: true, maintainAspectRatio: false,
      animation: false,
      plugins: { legend: { display: false } },
      scales: {
        x: { ticks: { maxTicksLimit: 6, color: '#5d7079', font: { size: 10 } }, grid: { display: false } },
        y: { suggestedMin: 0, suggestedMax: 25,
             ticks: { color: '#5d7079', font: { size: 10 } },
             grid: { color: '#eef2f3' } },
      },
    },
  });
}
function resetChart() {
  chart.data.labels = [];
  chart.data.datasets[0].data = [];
  chart.update('none');
  $('m-svm').textContent = '—';
}

// =====================================================================
// Harita (Leaflet)
// =====================================================================
function updateMap(lat, lng) {
  $('map-empty').classList.add('hidden');
  $('map').classList.remove('hidden');
  $('loc-meta').textContent = `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
  if (!map) {
    map = L.map('map', { zoomControl: true, attributionControl: false }).setView([lat, lng], 16);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19 }).addTo(map);
    marker = L.marker([lat, lng]).addTo(map);
    setTimeout(() => map.invalidateSize(), 200);
  } else {
    marker.setLatLng([lat, lng]);
    map.panTo([lat, lng]);
  }
}

// =====================================================================
// Cihaz ekleme + telefon eşleştirme
// =====================================================================
function openAddDevice() {
  const m = $('modal'), c = $('modal-content');
  c.innerHTML = `
    <div class="card-head" style="border:none;padding:0 0 14px">
      <h2>Yeni Cihaz Ekle</h2>
      <button class="btn btn-ghost btn-sm" id="m-close">Kapat</button>
    </div>
    <div class="field">
      <label>Cihaz adı</label>
      <input class="input" id="m-name" placeholder="Babaannenin Telefonu" />
    </div>
    <div class="field">
      <label>Platform <span class="muted">(opsiyonel)</span></label>
      <input class="input" id="m-platform" placeholder="iPhone SE 2020 / iOS Safari" />
    </div>
    <button class="btn btn-primary btn-block" id="m-create">Oluştur ve Eşleştir</button>`;
  m.classList.remove('hidden');
  $('m-close').onclick = () => m.classList.add('hidden');
  $('m-create').onclick = async () => {
    const name = $('m-name').value.trim();
    if (!name) return;
    const res = await api('POST', '/devices', { name, platform: $('m-platform').value.trim() });
    if (!res.ok) return;
    await loadDevices();
    showPairing(res.data.device);
  };
}

function showPairing(device) {
  const c = $('modal-content');
  const url = `${location.origin}/mobile.html?token=${device.device_token}`;
  c.innerHTML = `
    <div class="card-head" style="border:none;padding:0 0 14px">
      <h2>Telefonu Bağla</h2>
      <button class="btn btn-ghost btn-sm" id="m-close2">Kapat</button>
    </div>
    <p class="muted" style="font-size:13px;margin-top:0">
      “<b>${esc(device.name)}</b>” cihazı oluşturuldu. İzlenecek telefonun Safari tarayıcısında
      aşağıdaki adresi açın ve sensör + konum izinlerini verin.
    </p>
    <div class="field">
      <label>Eşleştirme adresi</label>
      <input class="input mono" id="pair-url" readonly value="${url}" style="font-size:12px" />
    </div>
    <button class="btn btn-primary btn-block" id="copy-url">Adresi Kopyala</button>
    <p class="auth-hint">İpucu: localhost yerine Mac’in LAN IP adresini kullanın
      (sunucu açılışında terminalde yazar).</p>`;
  $('m-close2').onclick = () => $('modal').classList.add('hidden');
  $('copy-url').onclick = () => {
    const inp = $('pair-url'); inp.select();
    navigator.clipboard?.writeText(inp.value);
    $('copy-url').textContent = 'Kopyalandı ✓';
  };
}

// =====================================================================
// Kullanıcılar (admin)
// =====================================================================
async function openUsers() {
  $('users-modal').classList.remove('hidden');
  const body = $('users-body');
  body.innerHTML = '<div class="empty">Yükleniyor…</div>';
  const res = await api('GET', '/users');
  if (!res.ok) { body.innerHTML = `<div class="empty">${res.error}</div>`; return; }
  const rows = res.data.users.map((u) => `
    <tr>
      <td><b>${esc(u.name)}</b><br><span class="muted" style="font-size:12px">${esc(u.email)}</span></td>
      <td><span class="badge ${u.role === 'admin' ? 'badge-anom' : 'badge-muted'}">${u.role === 'admin' ? 'Yönetici' : 'Kullanıcı'}</span></td>
      <td>${u.device_count} cihaz</td>
      <td>
        <button class="btn btn-ghost btn-sm" data-role="${u.id}" data-to="${u.role === 'admin' ? 'user' : 'admin'}">
          ${u.role === 'admin' ? 'Kullanıcı yap' : 'Yönetici yap'}
        </button>
      </td>
    </tr>`).join('');
  body.innerHTML = `<table class="tbl">
    <thead><tr><th>Kullanıcı</th><th>Rol</th><th>Cihaz</th><th></th></tr></thead>
    <tbody>${rows}</tbody></table>`;
  body.querySelectorAll('[data-role]').forEach((btn) => {
    btn.onclick = async () => {
      btn.disabled = true;
      const r = await api('PATCH', `/users/${btn.dataset.role}/role`, { role: btn.dataset.to });
      if (r.ok) openUsers();
    };
  });
}

// =====================================================================
// CSV indirme (Authorization başlığı gerektiği için blob ile)
// =====================================================================
async function downloadCsv(e) {
  e.preventDefault();
  const res = await fetch('/api/alarms/export.csv', {
    headers: { Authorization: 'Bearer ' + Auth.token },
  });
  const blob = await res.blob();
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'alarmlar.csv';
  a.click();
  URL.revokeObjectURL(a.href);
}

// --- yardımcı ---
function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
