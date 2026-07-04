import 'dotenv/config';
import cors from 'cors';
import express from 'express';
import morgan from 'morgan';
import {
  createItem,
  createPlace,
  deleteItem,
  deletePlace,
  getPlace,
  listItems,
  listPlaces,
  updateItem,
  updatePlace
} from './db.js';

const app = express();
const port = Number(process.env.PORT ?? 4000);
const allowedOrigins = process.env.CORS_ORIGIN
  ? process.env.CORS_ORIGIN.split(',').map((origin) => origin.trim())
  : null;

app.use(cors({
  origin(origin, callback) {
    if (!origin || !allowedOrigins || allowedOrigins.includes(origin)) {
      callback(null, true);
      return;
    }

    callback(new Error(`Origin ${origin} is not allowed by CORS`));
  }
}));
app.use(express.json({ limit: '1mb' }));
app.use(morgan('dev'));

function asyncHandler(handler) {
  return (req, res, next) => {
    Promise.resolve(handler(req, res, next)).catch(next);
  };
}

app.get('/health', (req, res) => {
  res.json({ ok: true });
});

app.get('/places', (req, res) => {
  res.json(listPlaces());
});

app.post('/places', (req, res) => {
  res.status(201).json(createPlace(req.body ?? {}));
});

app.get('/places/:id', (req, res) => {
  const place = getPlace(req.params.id);
  if (!place) {
    res.status(404).json({ error: 'Place not found' });
    return;
  }

  res.json(place);
});

app.patch('/places/:id', (req, res) => {
  const place = updatePlace(req.params.id, req.body ?? {});
  if (!place) {
    res.status(404).json({ error: 'Place not found' });
    return;
  }

  res.json(place);
});

app.delete('/places/:id', (req, res) => {
  if (!deletePlace(req.params.id)) {
    res.status(404).json({ error: 'Place not found' });
    return;
  }

  res.status(204).end();
});

app.get('/places/:id/items', (req, res) => {
  const items = listItems(req.params.id);
  if (!items) {
    res.status(404).json({ error: 'Place not found' });
    return;
  }

  res.json(items);
});

app.post('/places/:id/items', (req, res) => {
  const item = createItem(req.params.id, req.body ?? {});
  if (!item) {
    res.status(404).json({ error: 'Place not found' });
    return;
  }

  res.status(201).json(item);
});

app.patch('/places/:id/items/:itemId', (req, res) => {
  const item = updateItem(req.params.id, req.params.itemId, req.body ?? {});
  if (!item) {
    res.status(404).json({ error: 'Todo item not found' });
    return;
  }

  res.json(item);
});

app.delete('/places/:id/items/:itemId', (req, res) => {
  if (!deleteItem(req.params.id, req.params.itemId)) {
    res.status(404).json({ error: 'Todo item not found' });
    return;
  }

  res.status(204).end();
});

app.get('/geocode', asyncHandler(async (req, res) => {
  const address = String(req.query.address ?? '').trim();
  if (!address) {
    res.status(400).json({ error: 'address query parameter is required' });
    return;
  }

  if (!process.env.GOOGLE_MAPS_API_KEY) {
    res.status(501).json({
      error: 'GOOGLE_MAPS_API_KEY is not configured'
    });
    return;
  }

  const url = new URL('https://maps.googleapis.com/maps/api/geocode/json');
  url.searchParams.set('address', address);
  url.searchParams.set('key', process.env.GOOGLE_MAPS_API_KEY);

  const response = await fetch(url);
  if (!response.ok) {
    res.status(502).json({ error: 'Geocoding request failed' });
    return;
  }

  const payload = await response.json();
  const result = payload.results?.[0];

  if (payload.status !== 'OK' || !result) {
    res.status(404).json({
      error: 'No geocoding result found',
      status: payload.status
    });
    return;
  }

  res.json({
    address: result.formatted_address,
    latitude: result.geometry.location.lat,
    longitude: result.geometry.location.lng,
    placeId: result.place_id,
    types: result.types
  });
}));

app.use((err, req, res, next) => {
  if (res.headersSent) {
    next(err);
    return;
  }

  const status = err.status || 500;
  res.status(status).json({
    error: status === 500 ? 'Internal server error' : err.message
  });
});

app.listen(port, () => {
  console.log(`Maps Todo API listening on http://localhost:${port}`);
});

