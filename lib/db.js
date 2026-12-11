'use strict';
const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs');
const path = require('node:path');

const DB_PATH = process.env.DB_PATH || path.join(__dirname, '..', 'data', 'ratemytrainer.db');
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

const db = new DatabaseSync(DB_PATH);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS trainers (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    first_name  TEXT NOT NULL,
    last_name   TEXT NOT NULL,
    gym         TEXT NOT NULL DEFAULT '',
    city        TEXT NOT NULL,
    region      TEXT NOT NULL DEFAULT '',
    specialty   TEXT NOT NULL DEFAULT '',
    status      TEXT NOT NULL DEFAULT 'active',
    created_at  TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS reviews (
    id                 INTEGER PRIMARY KEY AUTOINCREMENT,
    trainer_id         INTEGER NOT NULL REFERENCES trainers(id) ON DELETE CASCADE,
    overall            INTEGER NOT NULL CHECK (overall BETWEEN 1 AND 5),
    knowledge          INTEGER NOT NULL CHECK (knowledge BETWEEN 1 AND 5),
    intensity          INTEGER NOT NULL CHECK (intensity BETWEEN 1 AND 5),
    would_train_again  INTEGER NOT NULL CHECK (would_train_again IN (0, 1)),
    format             TEXT NOT NULL DEFAULT '',
    duration           TEXT NOT NULL DEFAULT '',
    goal               TEXT NOT NULL DEFAULT '',
    tags               TEXT NOT NULL DEFAULT '',
    comment            TEXT NOT NULL,
    status             TEXT NOT NULL DEFAULT 'visible',
    ip_hash            TEXT NOT NULL DEFAULT '',
    created_at         TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX IF NOT EXISTS idx_reviews_trainer ON reviews (trainer_id, status);

  CREATE TABLE IF NOT EXISTS reports (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    review_id   INTEGER NOT NULL REFERENCES reviews(id) ON DELETE CASCADE,
    reason      TEXT NOT NULL,
    details     TEXT NOT NULL DEFAULT '',
    resolved    INTEGER NOT NULL DEFAULT 0,
    created_at  TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS messages (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    name        TEXT NOT NULL,
    email       TEXT NOT NULL,
    topic       TEXT NOT NULL,
    body        TEXT NOT NULL,
    handled     INTEGER NOT NULL DEFAULT 0,
    created_at  TEXT NOT NULL DEFAULT (datetime('now'))
  );
`);

module.exports = db;
