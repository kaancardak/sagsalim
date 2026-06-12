const Auth = {
  get token() { return localStorage.getItem('ss_token'); },
  get user() {
    try { return JSON.parse(localStorage.getItem('ss_user') || 'null'); }
    catch { return null; }
  },
  save(token, user) {
    localStorage.setItem('ss_token', token);
    localStorage.setItem('ss_user', JSON.stringify(user));
  },
  clear() {
    localStorage.removeItem('ss_token');
    localStorage.removeItem('ss_user');
  },
  require() {
    if (!this.token) { location.href = 'login.html'; }
  },
};

async function api(method, path, body) {
  const headers = { 'Content-Type': 'application/json' };
  if (Auth.token) headers['Authorization'] = 'Bearer ' + Auth.token;
  let res;
  try {
    res = await fetch('/api' + path, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch (e) {
    return { ok: false, status: 0, error: 'Sunucuya ulaşılamadı.' };
  }
  if (res.status === 401 && Auth.token) {
    Auth.clear();
    location.href = 'login.html';
    return { ok: false, status: 401, error: 'Oturum sona erdi.' };
  }
  let data = null;
  try { data = await res.json(); } catch { }
  if (!res.ok) {
    return { ok: false, status: res.status, error: (data && data.error) || 'İstek başarısız.', data };
  }
  return { ok: true, status: res.status, data };
}

function fmtTime(ts) {
  const d = new Date(ts);
  return d.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}
function fmtDateTime(ts) {
  const d = new Date(ts);
  return d.toLocaleString('tr-TR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}
function timeAgo(iso) {
  if (!iso) return 'hiç';
  const diff = Date.now() - new Date(iso).getTime();
  const s = Math.round(diff / 1000);
  if (s < 60) return s + ' sn önce';
  const m = Math.round(s / 60);
  if (m < 60) return m + ' dk önce';
  const h = Math.round(m / 60);
  if (h < 24) return h + ' sa önce';
  return Math.round(h / 24) + ' gün önce';
}
