const path = require('path');
const fs = require('fs');
const Database = require('better-sqlite3');
const config = require('../config');
const logger = require('../logger');

const dbDir = path.dirname(path.resolve(config.dbPath));
if (!fs.existsSync(dbDir)) {
  fs.mkdirSync(dbDir, { recursive: true });
}

const db = new Database(path.resolve(config.dbPath));
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

function initSchema() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      name          TEXT    NOT NULL,
      email         TEXT    NOT NULL UNIQUE,
      password_hash TEXT    NOT NULL,
      role          TEXT    NOT NULL DEFAULT 'user'  -- 'admin' | 'user'
                    CHECK (role IN ('admin','user')),
      created_at    TEXT    NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS devices (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id      INTEGER NOT NULL,
      name         TEXT    NOT NULL,             -- ör. "Babaannenin Telefonu"
      platform     TEXT,                          -- ör. "iPhone SE 2020 / iOS"
      device_token TEXT    NOT NULL UNIQUE,       -- mobil istemcinin kimliği
      last_seen    TEXT,
      created_at   TEXT    NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS sensor_readings (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      device_id   INTEGER NOT NULL,
      ts          INTEGER NOT NULL,   -- istemci zaman damgası (epoch ms)
      received_at INTEGER NOT NULL,   -- sunucu varış zamanı (epoch ms)
      acc_x       REAL,
      acc_y       REAL,
      acc_z       REAL,
      gyro_x      REAL,
      gyro_y      REAL,
      gyro_z      REAL,
      svm         REAL,               -- sqrt(ax^2+ay^2+az^2)
      lat         REAL,
      lng         REAL,
      FOREIGN KEY (device_id) REFERENCES devices(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_readings_device_ts
      ON sensor_readings (device_id, ts);

    CREATE TABLE IF NOT EXISTS alarms (
      id              INTEGER PRIMARY KEY AUTOINCREMENT,
      device_id       INTEGER NOT NULL,
      type            TEXT    NOT NULL            -- 'FALL' | 'INACTIVITY' | 'ANOMALY'
                      CHECK (type IN ('FALL','INACTIVITY','ANOMALY')),
      severity        TEXT    NOT NULL DEFAULT 'medium'
                      CHECK (severity IN ('low','medium','high')),
      message         TEXT    NOT NULL,
      value           REAL,                        -- tetikleyen ölçüm değeri
      ts              INTEGER NOT NULL,            -- olay zamanı (epoch ms)
      lat             REAL,
      lng             REAL,
      acknowledged    INTEGER NOT NULL DEFAULT 0,  -- 0/1
      acknowledged_by INTEGER,
      created_at      TEXT    NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (device_id) REFERENCES devices(id) ON DELETE CASCADE,
      FOREIGN KEY (acknowledged_by) REFERENCES users(id) ON DELETE SET NULL
    );
    CREATE INDEX IF NOT EXISTS idx_alarms_device_ts
      ON alarms (device_id, ts);
  `);
  logger.info('Veritabanı şeması hazır.');
}

initSchema();

module.exports = { db, initSchema };
