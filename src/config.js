require('dotenv').config();

const config = {
  // Sunucu
  port: parseInt(process.env.PORT || '3000', 10),
  host: process.env.HOST || '0.0.0.0',
  useHttps: (process.env.USE_HTTPS || 'true').toLowerCase() === 'true',

  // Kimlik doğrulama
  jwtSecret: process.env.JWT_SECRET || 'sag-salim-gelistirme-anahtari-degistirin',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  bcryptRounds: parseInt(process.env.BCRYPT_ROUNDS || '10', 10),

  // Veritabanı
  dbPath: process.env.DB_PATH || './data/sagsalim.db',

  analysis: {
    G: 9.81,
    freeFallThreshold: 0.45,   // g — serbest düşüş: SVM bu değerin altına iner
    impactThreshold: 2.2,      // g — çarpma: SVM bu değerin üstüne çıkar
    freeFallToImpactMs: 1200,  // serbest düşüş ile çarpma arası izin verilen süre (ms)
    postImpactSettleMs: 400,   // çarpma sonrası "oturma" süresi (çarpma sivri uçlarını dışla)
    postImpactStillMs: 1500,   // oturma sonrası bu süre boyunca hareketsizlik beklenir
    postImpactStillStd: 1.2,   // hareketsizlik kabulü için SVM standart sapma üst sınırı (m/s^2)

    // Hareketsizlik tespiti (kayan pencere)
    inactivityWindowMs: 20000, // demo için 20 sn (gerçek kullanımda dakikalar)
    inactivityStdThreshold: 0.6, // pencere içi SVM standart sapması bu değerin altındaysa hareketsiz
    inactivityMinSamples: 30,  // pencerede en az bu kadar örnek olmalı

    // İstatistiksel anomali (z-skoru, çevrimiçi ortalama/std)
    zScoreThreshold: 3.0,
    zWarmupSamples: 50,        // istatistik oturana kadar anomali üretme

    // Aynı tip alarmın tekrar üretilmemesi için bekleme (debounce)
    alarmCooldownMs: 10000,
  },
};

module.exports = config;
