const fs = require('fs');
const path = require('path');
const selfsigned = require('selfsigned');
const logger = require('../logger');

function ensureCert() {
  const certDir = path.resolve('./certs');
  const keyPath = path.join(certDir, 'key.pem');
  const certPath = path.join(certDir, 'cert.pem');

  if (fs.existsSync(keyPath) && fs.existsSync(certPath)) {
    return { key: fs.readFileSync(keyPath), cert: fs.readFileSync(certPath) };
  }

  fs.mkdirSync(certDir, { recursive: true });
  const attrs = [{ name: 'commonName', value: 'sagsalim.local' }];
  const pems = selfsigned.generate(attrs, {
    keySize: 2048,
    days: 365,
    algorithm: 'sha256',
    extensions: [
      { name: 'basicConstraints', cA: true },
      {
        name: 'subjectAltName',
        altNames: [
          { type: 2, value: 'localhost' },
          { type: 2, value: 'sagsalim.local' },
          { type: 7, ip: '127.0.0.1' },
        ],
      },
    ],
  });
  fs.writeFileSync(keyPath, pems.private);
  fs.writeFileSync(certPath, pems.cert);
  logger.info('Kendinden imzalı sertifika üretildi (certs/).');
  return { key: pems.private, cert: pems.cert };
}

module.exports = { ensureCert };
