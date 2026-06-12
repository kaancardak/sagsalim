const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const config = require('../config');
const { db, initSchema } = require('./database');

initSchema();

function upsertUser(name, email, password, role) {
  const existing = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  if (existing) return existing;
  const hash = bcrypt.hashSync(password, config.bcryptRounds);
  const info = db.prepare('INSERT INTO users (name, email, password_hash, role) VALUES (?,?,?,?)')
    .run(name, email, hash, role);
  return db.prepare('SELECT * FROM users WHERE id = ?').get(info.lastInsertRowid);
}

const admin = upsertUser('Yönetici', 'admin@sagsalim.local', 'admin123', 'admin');
const user = upsertUser('Bakıcı Ayşe', 'bakici@sagsalim.local', 'user123', 'user');

let device = db.prepare('SELECT * FROM devices WHERE name = ? AND user_id = ?')
  .get('Babaannenin Telefonu', user.id);
if (!device) {
  const token = crypto.randomBytes(24).toString('hex');
  const info = db.prepare('INSERT INTO devices (user_id, name, platform, device_token) VALUES (?,?,?,?)')
    .run(user.id, 'Babaannenin Telefonu', 'iPhone SE 2020 / iOS', token);
  device = db.prepare('SELECT * FROM devices WHERE id = ?').get(info.lastInsertRowid);
}

console.log('\n=== Demo verisi hazır ===');
console.log('Admin     : admin@sagsalim.local  / admin123');
console.log('Kullanıcı : bakici@sagsalim.local / user123');
console.log(`Cihaz     : "${device.name}" (id=${device.id})`);
console.log(`Cihaz token (mobil için): ${device.device_token}`);
console.log(`\nMobil eşleştirme linki örneği:`);
console.log(`  https://<MAC-IP>:${config.port}/mobile.html?token=${device.device_token}\n`);
