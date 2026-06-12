const fs = require('fs');
const path = require('path');
const http = require('http');
const https = require('https');
const os = require('os');
const express = require('express');
const cors = require('cors');
const morgan = require('morgan');
const { Server } = require('socket.io');
const swaggerUi = require('swagger-ui-express');

const config = require('./config');
const logger = require('./logger');
const { initSchema } = require('./db/database');
const { ensureCert } = require('./utils/cert');
const { initRealtime } = require('./services/realtime.service');
const { notFound, errorHandler } = require('./middleware/errorHandler');

const authRoutes = require('./routes/auth.routes');
const deviceRoutes = require('./routes/devices.routes');
const sensorRoutes = require('./routes/sensors.routes');
const alarmRoutes = require('./routes/alarms.routes');
const userRoutes = require('./routes/users.routes');

// 1) Veritabanı şeması
initSchema();

// 2) Express uygulaması
const app = express();
app.use(cors());
app.use(express.json({ limit: '1mb' }));
app.use(morgan('dev'));

app.use(express.static(path.join(__dirname, '..', 'public')));
app.get('/', (req, res) => res.redirect('/login.html'));

app.get('/api/health', (req, res) => res.json({ status: 'ok', time: Date.now() }));

app.use('/api/auth', authRoutes);
app.use('/api/devices', deviceRoutes);
app.use('/api/sensors', sensorRoutes);
app.use('/api/alarms', alarmRoutes);
app.use('/api/users', userRoutes);

const openapi = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'docs', 'openapi.json'), 'utf-8'));
app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(openapi));

app.use('/api', notFound);
app.use(errorHandler);

// 3) HTTP(S) sunucusu
let server;
if (config.useHttps) {
  server = https.createServer(ensureCert(), app);
} else {
  server = http.createServer(app);
}

// 4) Socket.io
const io = new Server(server, { cors: { origin: '*' } });
initRealtime(io);

// 5) Dinlemeye başla
server.listen(config.port, config.host, () => {
  const proto = config.useHttps ? 'https' : 'http';
  const ips = getLanIps();
  logger.info('====================================================');
  logger.info(' Sağ Salim platformu çalışıyor');
  logger.info(`  Panel  (Mac):     ${proto}://localhost:${config.port}`);
  ips.forEach((ip) => logger.info(`  Telefon (LAN):   ${proto}://${ip}:${config.port}/mobile.html`));
  logger.info(`  API Docs:         ${proto}://localhost:${config.port}/api/docs`);
  logger.info('====================================================');
  if (config.useHttps) {
    logger.info('Not: Sertifika kendinden imzalı; Safari "güvenli değil" uyarısı verir,');
    logger.info('     "Yine de Ziyaret Et" deyip devam edin (sensör/konum izinleri için gerekli).');
  }
});

function getLanIps() {
  const out = [];
  const ifaces = os.networkInterfaces();
  for (const name of Object.keys(ifaces)) {
    for (const ni of ifaces[name]) {
      if (ni.family === 'IPv4' && !ni.internal) out.push(ni.address);
    }
  }
  return out.length ? out : ['<MAC-IP-ADRESI>'];
}

module.exports = { app, server };
