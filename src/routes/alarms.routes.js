const express = require('express');
const { db } = require('../db/database');
const { authenticate } = require('../middleware/auth');

const router = express.Router();
router.use(authenticate);

function visibleDeviceIds(user) {
  if (user.role === 'admin') {
    return db.prepare('SELECT id FROM devices').all().map((r) => r.id);
  }
  return db.prepare('SELECT id FROM devices WHERE user_id = ?').all(user.id).map((r) => r.id);
}

router.get('/', (req, res) => {
  const ids = visibleDeviceIds(req.user);
  if (ids.length === 0) return res.json({ alarms: [] });

  const placeholders = ids.map(() => '?').join(',');
  let sql = `SELECT a.*, d.name AS device_name FROM alarms a
             JOIN devices d ON d.id = a.device_id
             WHERE a.device_id IN (${placeholders})`;
  const params = [...ids];
  if (req.query.type) { sql += ' AND a.type = ?'; params.push(req.query.type); }
  if (req.query.acknowledged === 'true') sql += ' AND a.acknowledged = 1';
  if (req.query.acknowledged === 'false') sql += ' AND a.acknowledged = 0';
  sql += ' ORDER BY a.ts DESC LIMIT ?';
  params.push(Math.min(parseInt(req.query.limit || '100', 10), 500));

  res.json({ alarms: db.prepare(sql).all(...params) });
});

router.post('/:id/ack', (req, res) => {
  const id = parseInt(req.params.id, 10);
  const alarm = db.prepare('SELECT * FROM alarms WHERE id = ?').get(id);
  if (!alarm) return res.status(404).json({ error: 'Alarm bulunamadı.' });
  if (!visibleDeviceIds(req.user).includes(alarm.device_id)) {
    return res.status(403).json({ error: 'Bu alarma erişim yetkiniz yok.' });
  }
  db.prepare('UPDATE alarms SET acknowledged = 1, acknowledged_by = ? WHERE id = ?')
    .run(req.user.id, id);
  res.json({ ok: true });
});

router.get('/export.csv', (req, res) => {
  const ids = visibleDeviceIds(req.user);
  const rows = ids.length
    ? db.prepare(`SELECT a.id, a.device_id, d.name AS device_name, a.type, a.severity,
                         a.message, a.value, a.ts, a.acknowledged
                  FROM alarms a JOIN devices d ON d.id = a.device_id
                  WHERE a.device_id IN (${ids.map(() => '?').join(',')})
                  ORDER BY a.ts DESC`).all(...ids)
    : [];

  const header = 'id,device_id,device_name,type,severity,message,value,timestamp_iso,acknowledged';
  const lines = rows.map((r) => [
    r.id, r.device_id, `"${(r.device_name || '').replace(/"/g, '""')}"`,
    r.type, r.severity, `"${(r.message || '').replace(/"/g, '""')}"`,
    r.value, new Date(r.ts).toISOString(), r.acknowledged,
  ].join(','));

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="alarmlar.csv"');
  res.send([header, ...lines].join('\n'));
});

module.exports = router;
