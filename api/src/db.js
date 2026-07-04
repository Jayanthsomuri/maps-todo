import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

const dataDir = process.env.DATA_DIR
  ? path.resolve(process.env.DATA_DIR)
  : path.resolve(process.cwd(), 'data');

fs.mkdirSync(dataDir, { recursive: true });

export const db = new DatabaseSync(path.join(dataDir, 'maps-todo.sqlite'));
db.exec('PRAGMA journal_mode = WAL');
db.exec('PRAGMA foreign_keys = ON');

db.exec(`
  CREATE TABLE IF NOT EXISTS places (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    address TEXT NOT NULL DEFAULT '',
    latitude REAL,
    longitude REAL,
    radius_meters INTEGER NOT NULL DEFAULT 250,
    search_terms TEXT NOT NULL DEFAULT '[]',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS todo_items (
    id TEXT PRIMARY KEY,
    place_id TEXT NOT NULL,
    text TEXT NOT NULL,
    completed INTEGER NOT NULL DEFAULT 0,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (place_id) REFERENCES places(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_todo_items_place_id
    ON todo_items(place_id);
`);

function now() {
  return new Date().toISOString();
}

function hasOwn(input, key) {
  return Object.prototype.hasOwnProperty.call(input, key);
}

function toNullableNumber(value, fieldName) {
  if (value === undefined || value === null || value === '') {
    return null;
  }

  const parsed = Number(value);
  if (!Number.isFinite(parsed)) {
    throw Object.assign(new Error(`${fieldName} must be a number`), { status: 400 });
  }

  return parsed;
}

function toRadius(value) {
  if (value === undefined || value === null || value === '') {
    return 250;
  }

  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed) || parsed < 25 || parsed > 10000) {
    throw Object.assign(
      new Error('radiusMeters must be an integer between 25 and 10000'),
      { status: 400 }
    );
  }

  return parsed;
}

function normalizeSearchTerms(value) {
  const rawTerms = Array.isArray(value)
    ? value
    : String(value ?? '')
      .split(/[\n,]/g);

  return [...new Set(
    rawTerms
      .map((term) => String(term).trim())
      .filter(Boolean)
  )];
}

function parseSearchTerms(value) {
  try {
    const parsed = JSON.parse(value || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function serializePlace(row) {
  if (!row) {
    return null;
  }

  return {
    id: row.id,
    name: row.name,
    address: row.address,
    latitude: row.latitude,
    longitude: row.longitude,
    radiusMeters: row.radius_meters,
    searchTerms: parseSearchTerms(row.search_terms),
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

function serializeItem(row) {
  if (!row) {
    return null;
  }

  return {
    id: row.id,
    placeId: row.place_id,
    text: row.text,
    completed: Boolean(row.completed),
    sortOrder: row.sort_order,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

function getPlaceRow(id) {
  return db.prepare('SELECT * FROM places WHERE id = ?').get(id);
}

function getItemRow(placeId, itemId) {
  return db
    .prepare('SELECT * FROM todo_items WHERE place_id = ? AND id = ?')
    .get(placeId, itemId);
}

function attachItems(places) {
  if (places.length === 0) {
    return [];
  }

  const ids = places.map((place) => place.id);
  const placeholders = ids.map(() => '?').join(',');
  const rows = db
    .prepare(`
      SELECT *
      FROM todo_items
      WHERE place_id IN (${placeholders})
      ORDER BY sort_order ASC, created_at ASC
    `)
    .all(...ids);

  const byPlace = new Map(places.map((place) => [place.id, []]));
  for (const row of rows) {
    byPlace.get(row.place_id)?.push(serializeItem(row));
  }

  return places.map((place) => ({
    ...place,
    items: byPlace.get(place.id) ?? []
  }));
}

export function listPlaces() {
  const places = db
    .prepare('SELECT * FROM places ORDER BY updated_at DESC')
    .all()
    .map(serializePlace);

  return attachItems(places);
}

export function getPlace(id) {
  const place = serializePlace(getPlaceRow(id));
  if (!place) {
    return null;
  }

  return attachItems([place])[0];
}

export function createPlace(input) {
  const name = String(input.name ?? '').trim();
  if (!name) {
    throw Object.assign(new Error('name is required'), { status: 400 });
  }

  const timestamp = now();
  const id = randomUUID();
  const latitude = toNullableNumber(input.latitude ?? input.lat, 'latitude');
  const longitude = toNullableNumber(input.longitude ?? input.lng, 'longitude');
  const radiusMeters = toRadius(input.radiusMeters ?? input.radius_meters);
  const searchTerms = normalizeSearchTerms(input.searchTerms ?? input.search_terms);
  const address = String(input.address ?? '').trim();
  const items = Array.isArray(input.items) ? input.items : [];

  db.exec('BEGIN');
  try {
    db.prepare(`
      INSERT INTO places (
        id,
        name,
        address,
        latitude,
        longitude,
        radius_meters,
        search_terms,
        created_at,
        updated_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      name,
      address,
      latitude,
      longitude,
      radiusMeters,
      JSON.stringify(searchTerms),
      timestamp,
      timestamp
    );

    const insertItem = db.prepare(`
      INSERT INTO todo_items (
        id,
        place_id,
        text,
        completed,
        sort_order,
        created_at,
        updated_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);

    items.forEach((item, index) => {
      const text = String(item.text ?? '').trim();
      if (!text) {
        return;
      }

      insertItem.run(
        randomUUID(),
        id,
        text,
        item.completed ? 1 : 0,
        Number.isFinite(Number(item.sortOrder)) ? Number(item.sortOrder) : index,
        timestamp,
        timestamp
      );
    });

    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }

  return getPlace(id);
}

export function updatePlace(id, input) {
  const existing = getPlaceRow(id);
  if (!existing) {
    return null;
  }

  const name = hasOwn(input, 'name')
    ? String(input.name ?? '').trim()
    : existing.name;

  if (!name) {
    throw Object.assign(new Error('name cannot be empty'), { status: 400 });
  }

  const address = hasOwn(input, 'address')
    ? String(input.address ?? '').trim()
    : existing.address;

  const latitude = hasOwn(input, 'latitude') || hasOwn(input, 'lat')
    ? toNullableNumber(input.latitude ?? input.lat, 'latitude')
    : existing.latitude;

  const longitude = hasOwn(input, 'longitude') || hasOwn(input, 'lng')
    ? toNullableNumber(input.longitude ?? input.lng, 'longitude')
    : existing.longitude;

  const radiusMeters = hasOwn(input, 'radiusMeters') || hasOwn(input, 'radius_meters')
    ? toRadius(input.radiusMeters ?? input.radius_meters)
    : existing.radius_meters;

  const searchTerms = hasOwn(input, 'searchTerms') || hasOwn(input, 'search_terms')
    ? normalizeSearchTerms(input.searchTerms ?? input.search_terms)
    : parseSearchTerms(existing.search_terms);

  db.prepare(`
    UPDATE places
    SET
      name = ?,
      address = ?,
      latitude = ?,
      longitude = ?,
      radius_meters = ?,
      search_terms = ?,
      updated_at = ?
    WHERE id = ?
  `).run(
    name,
    address,
    latitude,
    longitude,
    radiusMeters,
    JSON.stringify(searchTerms),
    now(),
    id
  );

  return getPlace(id);
}

export function deletePlace(id) {
  const result = db.prepare('DELETE FROM places WHERE id = ?').run(id);
  return result.changes > 0;
}

export function listItems(placeId) {
  if (!getPlaceRow(placeId)) {
    return null;
  }

  return db
    .prepare(`
      SELECT *
      FROM todo_items
      WHERE place_id = ?
      ORDER BY sort_order ASC, created_at ASC
    `)
    .all(placeId)
    .map(serializeItem);
}

export function createItem(placeId, input) {
  if (!getPlaceRow(placeId)) {
    return null;
  }

  const text = String(input.text ?? '').trim();
  if (!text) {
    throw Object.assign(new Error('text is required'), { status: 400 });
  }

  const maxOrder = db
    .prepare('SELECT MAX(sort_order) AS maxOrder FROM todo_items WHERE place_id = ?')
    .get(placeId);

  const timestamp = now();
  const id = randomUUID();
  const sortOrder = Number.isFinite(Number(input.sortOrder))
    ? Number(input.sortOrder)
    : Number(maxOrder?.maxOrder ?? -1) + 1;

  db.prepare(`
    INSERT INTO todo_items (
      id,
      place_id,
      text,
      completed,
      sort_order,
      created_at,
      updated_at
    )
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    placeId,
    text,
    input.completed ? 1 : 0,
    sortOrder,
    timestamp,
    timestamp
  );

  db.prepare('UPDATE places SET updated_at = ? WHERE id = ?').run(timestamp, placeId);
  return serializeItem(getItemRow(placeId, id));
}

export function updateItem(placeId, itemId, input) {
  const existing = getItemRow(placeId, itemId);
  if (!existing) {
    return null;
  }

  const text = hasOwn(input, 'text')
    ? String(input.text ?? '').trim()
    : existing.text;

  if (!text) {
    throw Object.assign(new Error('text cannot be empty'), { status: 400 });
  }

  const completed = hasOwn(input, 'completed')
    ? input.completed ? 1 : 0
    : existing.completed;

  const sortOrder = hasOwn(input, 'sortOrder')
    ? Number(input.sortOrder)
    : existing.sort_order;

  if (!Number.isFinite(sortOrder)) {
    throw Object.assign(new Error('sortOrder must be a number'), { status: 400 });
  }

  const timestamp = now();
  db.prepare(`
    UPDATE todo_items
    SET text = ?, completed = ?, sort_order = ?, updated_at = ?
    WHERE place_id = ? AND id = ?
  `).run(text, completed, sortOrder, timestamp, placeId, itemId);

  db.prepare('UPDATE places SET updated_at = ? WHERE id = ?').run(timestamp, placeId);
  return serializeItem(getItemRow(placeId, itemId));
}

export function deleteItem(placeId, itemId) {
  const timestamp = now();
  const result = db
    .prepare('DELETE FROM todo_items WHERE place_id = ? AND id = ?')
    .run(placeId, itemId);

  if (result.changes > 0) {
    db.prepare('UPDATE places SET updated_at = ? WHERE id = ?').run(timestamp, placeId);
  }

  return result.changes > 0;
}
