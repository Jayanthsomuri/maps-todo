# Maps Todo

Maps Todo is a local-first web app and Chrome extension that shows place-specific todo lists while you use Google Maps. Create a list for a place like Walmart, add tasks such as "buy milk" or "return package", then see that list when Google Maps is showing a matching destination or search.

## What It Does

- Manage saved places and todo lists in a React notepad-style UI.
- Store places, search terms, coordinates, radiuses, and todo items through an Express API.
- Cache saved places in a Manifest V3 Chrome extension for resilience.
- Detect Google Maps destinations using URL and page text matching.
- Optionally use browser geolocation to match nearby saved places.
- Inject a small shadow-DOM todo overlay into `https://www.google.com/maps/*`.

## Project Structure

```txt
maps-todo/
  api/         Node.js + Express REST API with SQLite persistence
  web/         React + Vite management UI
  extension/   Chrome extension, Manifest V3, no build step required
```

## Requirements

- Node.js 24 or newer
- npm
- Google Chrome

The API uses Node's built-in `node:sqlite` module, so there is no native SQLite npm package to compile on Windows.

## Quick Start

Install dependencies from the project root:

```bash
npm install
```

Start the API:

```bash
npm run dev:api
```

Start the React UI in a second terminal:

```bash
npm run dev:web
```

Open the app:

```txt
http://localhost:5173
```

The API runs at:

```txt
http://localhost:4000
```

## Using the Web App

1. Open `http://localhost:5173`.
2. Click `New place`.
3. Enter a place name, for example `Walmart`.
4. Add search terms, for example `walmart, walmart supercenter`.
5. Optionally add an address, latitude, longitude, and radius.
6. Add todo items.
7. Click `Save`.

Use `searchTerms` for broad matching across chains or categories. For example, a place named `Walmart` can include `walmart`, `walmart supercenter`, and `grocery pickup`.

## Chrome Extension Setup

1. Open `chrome://extensions`.
2. Enable `Developer mode`.
3. Click `Load unpacked`.
4. Select the `maps-todo/extension` folder.
5. Click the extension icon.
6. Press `Refresh places`.
7. Open `https://www.google.com/maps/`.
8. Search for a saved place name or search term.

When a match is found, the extension injects a todo overlay into Google Maps.

## API Endpoints

### Places

```txt
GET    /places
POST   /places
GET    /places/:id
PATCH  /places/:id
DELETE /places/:id
```

### Todo Items

```txt
GET    /places/:id/items
POST   /places/:id/items
PATCH  /places/:id/items/:itemId
DELETE /places/:id/items/:itemId
```

### Health Check

```txt
GET /health
```

### Optional Geocoding

```txt
GET /geocode?address=...
```

Set `GOOGLE_MAPS_API_KEY` in `api/.env` to enable Google Geocoding API lookups.

Example `api/.env`:

```env
PORT=4000
CORS_ORIGIN=http://localhost:5173
GOOGLE_MAPS_API_KEY=
```

## Data Model

Each place has:

- `id`
- `name`
- `address`
- `latitude`
- `longitude`
- `radiusMeters`
- `searchTerms`
- nested `items`

Each todo item has:

- `id`
- `placeId`
- `text`
- `completed`
- `sortOrder`

## Development Scripts

```bash
npm run dev:api
npm run dev:web
npm run build:web
npm run start:api
```

## Current Limitations

- Desktop geolocation depends on browser and device support.
- Google Maps DOM structure can change, so the content-script matcher may need maintenance over time.
- Native Google Maps mobile apps cannot be modified by browser extensions.
- Mobile support should be implemented later as a separate React Native geofencing companion app.

## Next Steps

- Make the Google Maps overlay interactive so tasks can be checked off from Maps.
- Add auth before hosting the API outside localhost.
- Move to Postgres when multi-device sync or production hosting is needed.
- Add automated API tests and extension matching tests.

