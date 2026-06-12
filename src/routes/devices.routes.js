const express = require('express');
const crypto = require('crypto');
const { db } = require('../db/database');
const { authenticate } = require('../middleware/auth');

const router = express.Router();
router.use(authenticate);

function loadDeviceOrDeny(req, res, next) {
  const id = parseInt(req.params.id, 10);
  const device = db.prepare('SELECT * FROM devices WHERE id = ?').get(id);
  if (!device) return res.status(404).json({ error: 'Cihaz bulunamadı.' });
  if (req.user.role !== 'admin' && device.user_id !== req.user.id) {
    return res.status(403).json({ error: 'Bu cihaza erişim yetkiniz yok.' });
  }
  req.device = device;
  next();
}

router.get('/', (req, res) => {
  const rows = req.user.role === 'admin'
    ? db.prepare(`SELECT d.*, u.name AS owner_name FROM devices d
                  JOIN users u ON u.id = d.user_id ORDER BY d.id DESC`).all()
    : db.prepare(`SELECT d.*, u.name AS owner_name FROM devices d
                  JOIN users u ON u.id = d.user_id
                  WHERE d.user_id = ? ORDER BY d.id DESC`).all(req.user.id);
  res.json({ devices: rows });
});

router.post('/', (req, res) => {
  const { name, platform } = req.body || {};
  if (!name || typeof name !== 'string') {
    return res.status(400).json({ error: 'name zorunludur.' });
  }
  const token = crypto.randomBytes(24).toString('hex');
  const info = db
    .prepare('INSERT INTO devices (user_id, name, platform, device_token) VALUES (?, ?, ?, ?)')
    .run(req.user.id, name.trim(), platform || null, token);
  const device = db.prepare('SELECT * FROM devices WHERE id = ?').get(info.lastInsertRowid);
  res.status(201).json({ device });
});

router.get('/:id', loadDeviceOrDeny, (req, res) => {
  res.json({ device: req.device });
});

router.delete('/:id', loadDeviceOrDeny, (req, res) => {
  db.prepare('DELETE FROM devices WHERE id = ?').run(req.device.id);
  res.json({ ok: true });
});

router.get('/:id/readings', loadDeviceOrDeny, (req, res) => {
  const limit = Math.min(parseInt(req.query.limit || '300', 10), 2000);
  const from = req.query.from ? parseInt(req.query.from, 10) : null;
  const to = req.query.to ? parseInt(req.query.to, 10) : null;

  let sql = 'SELECT ts, svm, acc_x, acc_y, acc_z, lat, lng FROM sensor_readings WHERE device_id = ?';
  const params = [req.device.id];
  if (from) { sql += ' AND ts >= ?'; params.push(from); }
  if (to) { sql += ' AND ts <= ?'; params.push(to); }
  sql += ' ORDER BY ts DESC LIMIT ?';
  params.push(limit);

  const rows = db.prepare(sql).all(...params).reverse();
  res.json({ readings: rows });
});

router.get('/:id/alarms', loadDeviceOrDeny, (req, res) => {
  const rows = db
    .prepare('SELECT * FROM alarms WHERE device_id = ? ORDER BY ts DESC LIMIT 200')
    .all(req.device.id);
  res.json({ alarms: rows });
});

module.exports = router;
