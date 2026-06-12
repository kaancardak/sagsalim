/**
 * services/realtime.service.js
 * Socket.io ile gerçek zamanlı veri akışı yönetimi.
 *
 * Akış: Mobil istemci sensör verisini REST ile gönderir -> sunucu işler/saklar ->
 * bu modül üzerinden ilgili izleme paneline (WebSocket) canlı olarak iletilir.
 *
 * Odalar:
 *   device:<id>  -> o cihaza abone olan paneller
 *   admins       -> tüm yöneticiler (genel olay akışı)
 */
const jwt = require('jsonwebtoken');
const config = require('../config');
const logger = require('../logger');
const { db } = require('../db/database');

let ioRef = null;

function userOwnsDevice(userId, role, deviceId) {
  if (role === 'admin') return true;
  const row = db.prepare('SELECT user_id FROM devices WHERE id = ?').get(deviceId);
  return row && row.user_id === userId;
}

/**
 * Socket.io sunucusunu başlatır; kimlik doğrulama ve abonelik mantığını kurar.
 */
function initRealtime(io) {
  ioRef = io;

  // Bağlantı kimlik doğrulaması (handshake.auth.token)
  io.use((socket, next) => {
    const token = socket.handshake.auth && socket.handshake.auth.token;
    if (!token) return next(new Error('Token gerekli'));
    try {
      const payload = jwt.verify(token, config.jwtSecret);
      socket.user = { id: payload.sub, role: payload.role, name: payload.name };
      next();
    } catch (e) {
      next(new Error('Geçersiz token'));
    }
  });

  io.on('connection', (socket) => {
    logger.debug(`Socket bağlandı: kullanıcı #${socket.user.id} (${socket.user.role})`);
    if (socket.user.role === 'admin') socket.join('admins');

    // Bir cihaza abone ol (yetki kontrolü ile)
    socket.on('subscribe', (deviceId) => {
      const id = parseInt(deviceId, 10);
      if (!Number.isInteger(id)) return;
      if (userOwnsDevice(socket.user.id, socket.user.role, id)) {
        socket.join(`device:${id}`);
        socket.emit('subscribed', { deviceId: id });
      } else {
        socket.emit('error_msg', { error: 'Bu cihaza erişim yetkiniz yok.' });
      }
    });

    socket.on('unsubscribe', (deviceId) => {
      socket.leave(`device:${parseInt(deviceId, 10)}`);
    });

    socket.on('disconnect', () => {
      logger.debug(`Socket ayrıldı: kullanıcı #${socket.user.id}`);
    });
  });

  logger.info('Gerçek zamanlı (Socket.io) katmanı hazır.');
}

/** Cihazın güncel okumasını ilgili odalara yayınla. */
function emitReading(deviceId, reading) {
  if (!ioRef) return;
  ioRef.to(`device:${deviceId}`).emit('reading', { deviceId, ...reading });
}

/** Yeni alarmı ilgili odalara + admin odasına yayınla. */
function emitAlarm(deviceId, alarm) {
  if (!ioRef) return;
  ioRef.to(`device:${deviceId}`).emit('alarm', { deviceId, ...alarm });
  ioRef.to('admins').emit('alarm', { deviceId, ...alarm });
}

/** Cihaz durum güncellemesi (çevrimiçi/son görülme). */
function emitDeviceStatus(deviceId, status) {
  if (!ioRef) return;
  ioRef.to(`device:${deviceId}`).emit('device_status', { deviceId, ...status });
  ioRef.to('admins').emit('device_status', { deviceId, ...status });
}

module.exports = { initRealtime, emitReading, emitAlarm, emitDeviceStatus };
