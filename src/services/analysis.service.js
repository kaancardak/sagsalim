const config = require('../config');
const A = config.analysis;
const G = A.G;

function computeSvm(ax, ay, az) {
  return Math.sqrt(ax * ax + ay * ay + az * az);
}

function std(values) {
  const n = values.length;
  if (n < 2) return 0;
  const mean = values.reduce((s, v) => s + v, 0) / n;
  const variance = values.reduce((s, v) => s + (v - mean) ** 2, 0) / (n - 1);
  return Math.sqrt(variance);
}

class DeviceAnalyzer {
  constructor(deviceId) {
    this.deviceId = deviceId;

    // --- Düşme durum makinesi ---
    this.lastFreeFallTs = null; // son serbest düşüş anının zaman damgası
    this.impactTs = null;       // çarpma anının zaman damgası
    this.stillnessStart = null; // çarpma + oturma süresi sonrası hareketsizlik değerlendirme başlangıcı
    this.postImpactSamples = []; // hareketsizlik penceresi SVM örnekleri {ts, svm}

    // --- Hareketsizlik penceresi ---
    this.window = []; // {ts, svm}

    // --- z-skoru için çevrimiçi istatistik (Welford) ---
    this.count = 0;
    this.mean = 0;
    this.m2 = 0;

    // --- Alarm tekrar engelleme ---
    this.lastAlarmTs = { FALL: 0, INACTIVITY: 0, ANOMALY: 0 };
  }

  _cooldownPassed(type, ts) {
    return ts - (this.lastAlarmTs[type] || 0) >= A.alarmCooldownMs;
  }

  _updateWelford(x) {
    this.count += 1;
    const delta = x - this.mean;
    this.mean += delta / this.count;
    this.m2 += delta * (x - this.mean);
  }

  _stdOnline() {
    if (this.count < 2) return 0;
    return Math.sqrt(this.m2 / (this.count - 1));
  }

  /**
   * Tek bir okumayı işler. Üretilen alarmları (0..n) dizi olarak döndürür.
   * @param {{ts:number, svm:number, lat?:number, lng?:number}} r
   */
  process(r) {
    const alarms = [];
    const { ts, svm } = r;
    const svmG = svm / G;

    // 1) DÜŞME -------------------------------------------------------------
    // Serbest düşüş anı yakala
    if (svmG < A.freeFallThreshold) {
      this.lastFreeFallTs = ts;
    }
    // Çarpma: serbest düşüşten kısa süre sonra yüksek ivme
    if (this.impactTs === null && svmG > A.impactThreshold &&
        this.lastFreeFallTs !== null &&
        ts - this.lastFreeFallTs <= A.freeFallToImpactMs) {
      this.impactTs = ts;
      this.stillnessStart = ts + A.postImpactSettleMs;
      this.postImpactSamples = [];
    }
    // Çarpma sonrası hareketsizlik penceresini biriktir ve değerlendir
    if (this.impactTs !== null) {
      if (ts >= this.stillnessStart) this.postImpactSamples.push({ ts, svm });
      if (ts - this.stillnessStart >= A.postImpactStillMs) {
        const stillStd = std(this.postImpactSamples.map((s) => s.svm));
        if (this.postImpactSamples.length >= 5 &&
            stillStd <= A.postImpactStillStd && this._cooldownPassed('FALL', ts)) {
          this.lastAlarmTs.FALL = ts;
          alarms.push({
            type: 'FALL',
            severity: 'high',
            message: 'Düşme şüphesi: serbest düşüş, çarpma ve ardından hareketsizlik tespit edildi.',
            value: Number(svmG.toFixed(2)),
            ts: this.impactTs,
            lat: r.lat, lng: r.lng,
          });
        }
        this.impactTs = null;
        this.stillnessStart = null;
        this.lastFreeFallTs = null;
        this.postImpactSamples = [];
      }
    }

    // 2) HAREKETSİZLİK -----------------------------------------------------
    this.window.push({ ts, svm });
    const cutoff = ts - A.inactivityWindowMs;
    while (this.window.length && this.window[0].ts < cutoff) {
      this.window.shift();
    }
    const span = this.window.length ? ts - this.window[0].ts : 0;
    if (span >= A.inactivityWindowMs && this.window.length >= A.inactivityMinSamples) {
      const wStd = std(this.window.map((s) => s.svm));
      if (wStd < A.inactivityStdThreshold && this._cooldownPassed('INACTIVITY', ts)) {
        this.lastAlarmTs.INACTIVITY = ts;
        alarms.push({
          type: 'INACTIVITY',
          severity: 'medium',
          message: `Uzun süreli hareketsizlik: ${Math.round(A.inactivityWindowMs / 1000)} sn boyunca hareket yok.`,
          value: Number(wStd.toFixed(3)),
          ts,
          lat: r.lat, lng: r.lng,
        });
      }
    }

    // 3) İSTATİSTİKSEL ANOMALİ (z-skoru) -----------------------------------
    const s = this._stdOnline();
    if (this.count >= A.zWarmupSamples && s > 0) {
      const z = Math.abs((svm - this.mean) / s);
      if (z > A.zScoreThreshold && this._cooldownPassed('ANOMALY', ts)) {
        this.lastAlarmTs.ANOMALY = ts;
        alarms.push({
          type: 'ANOMALY',
          severity: 'low',
          message: `İstatistiksel anomali: ivme normalden saptı (z=${z.toFixed(1)}).`,
          value: Number(z.toFixed(2)),
          ts,
          lat: r.lat, lng: r.lng,
        });
      }
    }
    this._updateWelford(svm);

    return alarms;
  }
}

class AnalyzerManager {
  constructor() {
    this.analyzers = new Map();
  }
  get(deviceId) {
    if (!this.analyzers.has(deviceId)) {
      this.analyzers.set(deviceId, new DeviceAnalyzer(deviceId));
    }
    return this.analyzers.get(deviceId);
  }
  reset(deviceId) {
    this.analyzers.delete(deviceId);
  }
}

module.exports = { AnalyzerManager, DeviceAnalyzer, computeSvm, std };
