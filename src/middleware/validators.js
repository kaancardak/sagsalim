function isNonEmptyString(v) {
  return typeof v === 'string' && v.trim().length > 0;
}

function isEmail(v) {
  return typeof v === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
}

function isFiniteNumber(v) {
  return typeof v === 'number' && Number.isFinite(v);
}

function validateRegister(req, res, next) {
  const { name, email, password } = req.body || {};
  const errors = [];
  if (!isNonEmptyString(name)) errors.push('name zorunludur.');
  if (!isEmail(email)) errors.push('Geçerli bir email zorunludur.');
  if (!isNonEmptyString(password) || password.length < 6)
    errors.push('password en az 6 karakter olmalıdır.');
  if (errors.length) return res.status(400).json({ error: 'Doğrulama hatası', details: errors });
  next();
}

function validateReadingBatch(req, res, next) {
  const body = req.body || {};
  if (!Array.isArray(body.readings) || body.readings.length === 0) {
    return res.status(400).json({ error: 'readings (boş olmayan dizi) zorunludur.' });
  }
  if (body.readings.length > 200) {
    return res.status(400).json({ error: 'Tek pakette en fazla 200 okuma gönderilebilir.' });
  }
  for (const r of body.readings) {
    if (!isFiniteNumber(r.ts) ||
        !isFiniteNumber(r.accX) || !isFiniteNumber(r.accY) || !isFiniteNumber(r.accZ)) {
      return res.status(400).json({
        error: 'Her okuma ts, accX, accY, accZ (sayısal) alanlarını içermelidir.',
      });
    }
  }
  next();
}

module.exports = { validateRegister, validateReadingBatch, isEmail, isNonEmptyString };
