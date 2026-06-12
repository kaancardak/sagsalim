const logger = require('../logger');

function notFound(req, res) {
  res.status(404).json({ error: 'Kaynak bulunamadı', path: req.originalUrl });
}

function errorHandler(err, req, res, next) {
  logger.error('İşlenmeyen hata:', err.message);
  if (process.env.DEBUG) logger.error(err.stack);
  const status = err.status || 500;
  res.status(status).json({
    error: status === 500 ? 'Sunucu hatası' : err.message,
  });
}

module.exports = { notFound, errorHandler };
