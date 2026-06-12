const express = require('express');
const bcrypt = require('bcryptjs');
const config = require('../config');
const { db } = require('../db/database');
const { signToken, authenticate } = require('../middleware/auth');
const { validateRegister } = require('../middleware/validators');

const router = express.Router();

router.post('/register', validateRegister, (req, res) => {
  const { name, email, password } = req.body;
  const exists = db.prepare('SELECT id FROM users WHERE email = ?').get(email.toLowerCase());
  if (exists) {
    return res.status(409).json({ error: 'Bu email zaten kayıtlı.' });
  }
  const userCount = db.prepare('SELECT COUNT(*) AS c FROM users').get().c;
  const role = userCount === 0 ? 'admin' : 'user';
  const hash = bcrypt.hashSync(password, config.bcryptRounds);
  const info = db
    .prepare('INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)')
    .run(name.trim(), email.toLowerCase(), hash, role);
  const user = { id: info.lastInsertRowid, name: name.trim(), role };
  const token = signToken(user);
  res.status(201).json({ token, user: { id: user.id, name: user.name, email: email.toLowerCase(), role } });
});

router.post('/login', (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) {
    return res.status(400).json({ error: 'email ve password zorunludur.' });
  }
  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(String(email).toLowerCase());
  if (!user || !bcrypt.compareSync(password, user.password_hash)) {
    return res.status(401).json({ error: 'Email veya parola hatalı.' });
  }
  const token = signToken(user);
  res.json({ token, user: { id: user.id, name: user.name, email: user.email, role: user.role } });
});

router.get('/me', authenticate, (req, res) => {
  const user = db.prepare('SELECT id, name, email, role, created_at FROM users WHERE id = ?').get(req.user.id);
  if (!user) return res.status(404).json({ error: 'Kullanıcı bulunamadı.' });
  res.json({ user });
});

module.exports = router;
