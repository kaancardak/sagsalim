const express = require('express');
const { db } = require('../db/database');
const { validateReadingBatch } = require('../middleware/validators');
const { AnalyzerManager, computeSvm } = require('../services/analysis.service');
const realtime = require('../services/realtime.service');

const router = express.Router();
const analyzers = new AnalyzerManager();

const insertReading = db.prepare(`
  INSERT INTO sensor_readings
    (device_id, ts, received_at, acc_x, acc_y, acc_z, gyro_x, gyro_y, gyro_z, svm, lat, lng)
  VALUES (@device_id, @ts, @received_at, @acc_x, @acc_y, @acc_z, @gyro_x, @gyro_y, @gyro_z, @svm, @lat, @lng)
`);
const insertAlarm = db.prepare(`
  INSERT INTO alarms (device_id, type, severity, message, value, ts, lat, lng)
  VALUES (@device_id, @type, @severity, @message, @value, @ts, @lat, @lng)
`);

function resolveDevice(req, res, next) {
  const token = req.headers['x-device-token'] || (req.body && req.body.deviceToken);
  if (!token) return res.status(401).json({ error: 'x-device-token başlığı gerekli.' });
  const device = db.prepare('SELECT * FROM devices WHERE device_token = ?').get(token);
  if (!device) return res.status(401).json({ error: 'Geçersiz cihaz token.' });
  req.device = device;
  next();
}

router.get('/device', resolveDevice, (req, res) => {
  res.json({ device: { id: req.device.id, name: req.device.name, platform: req.device.platform } });
});

router.post('/readings', resolveDevice, validateReadingBatch, (req, res) => {
  const device = req.device;
  const now = Date.now();
  const analyzer = analyzers.get(device.id);
  const createdAlarms = [];
  let lastReading = null;

  const runBatch = db.transaction((readings) => {
    for (const raw of readings) {
      const svm = computeSvm(raw.accX, raw.accY, raw.accZ);
      const row = {
        device_id: device.id,
        ts: raw.ts,
        received_at: now,
        acc_x: raw.accX, acc_y: raw.accY, acc_z: raw.accZ,
        gyro_x: raw.gyroX ?? null, gyro_y: raw.gyroY ?? null, gyro_z: raw.gyroZ ?? null,
        svm,
        lat: raw.lat ?? null, lng: raw.lng ?? null,
      };
      insertReading.run(row);
      lastReading = { ts: raw.ts, svm: Number(svm.toFixed(3)), lat: row.lat, lng: row.lng };

      const alarms = analyzer.process({ ts: raw.ts, svm, lat: row.lat, lng: row.lng });
      for (const a of alarms) {
        const info = insertAlarm.run({
          device_id: device.id,
          type: a.type, severity: a.severity, message: a.message,
          value: a.value, ts: a.ts, lat: a.lat ?? null, lng: a.lng ?? null,
        });
        createdAlarms.push({ id: info.lastInsertRowid, ...a, device_id: device.id });
      }
    }
  });
  runBatch(req.body.readings);

  db.prepare('UPDATE devices SET last_seen = ? WHERE id = ?').run(new Date(now).toISOString(), device.id);

  if (lastReading) realtime.emitReading(device.id, lastReading);
  realtime.emitDeviceStatus(device.id, { online: true, lastSeen: now });
  for (const a of createdAlarms) realtime.emitAlarm(device.id, a);

  res.status(201).json({
    stored: req.body.readings.length,
    alarms: createdAlarms.map((a) => ({ id: a.id, type: a.type, severity: a.severity, message: a.message })),
  });
});

module.exports = router;
