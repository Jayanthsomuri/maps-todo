const CACHE_KEY = 'mapsTodoPlacesCache';
const HOST_ID = 'maps-todo-shadow-host';

let places = [];
let lastText = '';
let lastPosition = null;
let activePlaceId = null;
let dismissedPlaceId = null;
let evaluateTimer = null;

function sendRuntimeMessage(message) {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage(message, (response) => {
      if (chrome.runtime.lastError) {
        resolve(null);
        return;
      }

      resolve(response);
    });
  });
}

async function loadPlaces() {
  const response = await sendRuntimeMessage({ type: 'GET_PLACES' });
  places = response?.cache?.places ?? [];
  evaluate('cache');

  sendRuntimeMessage({ type: 'REFRESH_PLACES' }).then((refreshResponse) => {
    if (refreshResponse?.cache?.places) {
      places = refreshResponse.cache.places;
      evaluate('refresh');
    }
  });
}

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName === 'local' && changes[CACHE_KEY]) {
    places = changes[CACHE_KEY].newValue?.places ?? [];
    evaluate('storage');
  }
});

function debounceEvaluate(reason) {
  window.clearTimeout(evaluateTimer);
  evaluateTimer = window.setTimeout(() => evaluate(reason), 350);
}

function cleanToken(value) {
  let decoded = String(value || '');
  try {
    decoded = decodeURIComponent(decoded);
  } catch {
    decoded = decoded.replace(/%/g, ' ');
  }

  return decoded
    .replace(/\+/g, ' ')
    .replace(/!.*$/g, ' ')
    .replace(/^@[-0-9.,a-z]+$/i, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractTextFromUrl() {
  const url = new URL(window.location.href);
  const query = url.searchParams.get('q') || url.searchParams.get('query') || '';
  const segments = url.pathname
    .split('/')
    .map(cleanToken)
    .filter(Boolean);

  const candidates = [query];

  for (const marker of ['place', 'search']) {
    const index = segments.indexOf(marker);
    if (index >= 0 && segments[index + 1]) {
      candidates.push(segments[index + 1]);
    }
  }

  const dirIndex = segments.indexOf('dir');
  if (dirIndex >= 0) {
    const routeParts = segments
      .slice(dirIndex + 1)
      .filter((part) => !part.startsWith('@') && part.length > 2);
    candidates.push(routeParts.at(-1));
  }

  return candidates.filter(Boolean).join(' ');
}

function isVisible(element) {
  const rect = element.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

function extractTextFromDom() {
  const candidates = [];
  const selectors = [
    'h1',
    '[role="heading"]',
    'input[aria-label]',
    'input[placeholder]',
    'button[aria-label]'
  ];

  document.querySelectorAll(selectors.join(',')).forEach((element) => {
    if (!isVisible(element)) {
      return;
    }

    const value = element.value || element.textContent || element.getAttribute('aria-label') || '';
    const cleaned = cleanToken(value);

    if (cleaned.length >= 3 && cleaned.length <= 120) {
      candidates.push(cleaned);
    }
  });

  return [...new Set(candidates)].slice(0, 12).join(' ');
}

function normalizeText(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function termsForPlace(place) {
  return [
    place.name,
    place.address,
    ...(place.searchTerms ?? [])
  ]
    .map(normalizeText)
    .filter((term) => term.length >= 3);
}

function findTextMatch(rawText) {
  const text = normalizeText(rawText);
  if (!text) {
    return null;
  }

  let best = null;

  for (const place of places) {
    for (const term of termsForPlace(place)) {
      const matched = text.includes(term) || (term.length >= 6 && term.includes(text));
      if (!matched) {
        continue;
      }

      const score = term.length;
      if (!best || score > best.score) {
        best = { place, score };
      }
    }
  }

  return best?.place ?? null;
}

function distanceMeters(a, b) {
  const earthRadius = 6371000;
  const lat1 = a.latitude * Math.PI / 180;
  const lat2 = b.latitude * Math.PI / 180;
  const deltaLat = (b.latitude - a.latitude) * Math.PI / 180;
  const deltaLng = (b.longitude - a.longitude) * Math.PI / 180;
  const sinLat = Math.sin(deltaLat / 2);
  const sinLng = Math.sin(deltaLng / 2);
  const h = sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLng * sinLng;

  return earthRadius * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

function findLocationMatch(position) {
  if (!position) {
    return null;
  }

  let closest = null;

  for (const place of places) {
    if (!Number.isFinite(place.latitude) || !Number.isFinite(place.longitude)) {
      continue;
    }

    const meters = distanceMeters(position, {
      latitude: Number(place.latitude),
      longitude: Number(place.longitude)
    });

    const radius = Number(place.radiusMeters || 250);
    if (meters <= radius && (!closest || meters < closest.meters)) {
      closest = { place, meters };
    }
  }

  return closest;
}

function getHost() {
  let host = document.getElementById(HOST_ID);
  if (host) {
    return host;
  }

  host = document.createElement('div');
  host.id = HOST_ID;
  document.documentElement.appendChild(host);
  host.attachShadow({ mode: 'open' });
  return host;
}

function renderOverlay(place, reason) {
  if (dismissedPlaceId === place.id) {
    return;
  }

  activePlaceId = place.id;
  const host = getHost();
  const root = host.shadowRoot;
  const items = place.items ?? [];
  const openItems = items.filter((item) => !item.completed);

  root.innerHTML = `
    <style>
      :host {
        all: initial;
        color: #17201c;
        font-family: Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      }

      .panel {
        position: fixed;
        top: 84px;
        right: 18px;
        z-index: 2147483647;
        width: min(360px, calc(100vw - 32px));
        border: 1px solid #c8d6cc;
        border-radius: 8px;
        background: #fffdf8;
        box-shadow: 0 18px 55px rgba(23, 32, 28, 0.22);
        overflow: hidden;
      }

      .header {
        display: flex;
        align-items: flex-start;
        justify-content: space-between;
        gap: 12px;
        border-bottom: 1px solid #e3dfd3;
        background: #edf4ef;
        padding: 14px;
      }

      h2,
      p {
        margin: 0;
      }

      h2 {
        font-size: 17px;
        line-height: 1.2;
      }

      p,
      li,
      button {
        font-size: 13px;
      }

      .reason {
        margin-top: 4px;
        color: #5c6b64;
      }

      .close {
        display: inline-flex;
        width: 30px;
        height: 30px;
        align-items: center;
        justify-content: center;
        border: 1px solid #c8d6cc;
        border-radius: 8px;
        background: #fffdf8;
        color: #24312c;
        cursor: pointer;
      }

      .body {
        display: grid;
        gap: 10px;
        padding: 14px;
      }

      ul {
        display: grid;
        gap: 8px;
        margin: 0;
        padding: 0;
        list-style: none;
      }

      li {
        display: grid;
        grid-template-columns: 18px minmax(0, 1fr);
        gap: 8px;
        line-height: 1.35;
      }

      .dot {
        width: 16px;
        height: 16px;
        margin-top: 1px;
        border: 1px solid #1f6f52;
        border-radius: 50%;
      }

      .done {
        color: #68756f;
        text-decoration: line-through;
      }

      .empty {
        color: #68756f;
      }
    </style>
    <section class="panel" role="dialog" aria-label="Maps todo reminder">
      <div class="header">
        <div>
          <h2>${escapeHtml(place.name)}</h2>
          <p class="reason">${escapeHtml(reason)}</p>
        </div>
        <button class="close" type="button" title="Close">x</button>
      </div>
      <div class="body">
        <p>${openItems.length} open of ${items.length} todos</p>
        ${
          items.length
            ? `<ul>${items.map((item) => `
                <li>
                  <span class="dot"></span>
                  <span class="${item.completed ? 'done' : ''}">${escapeHtml(item.text)}</span>
                </li>
              `).join('')}</ul>`
            : '<p class="empty">No todos saved for this place.</p>'
        }
      </div>
    </section>
  `;

  root.querySelector('.close')?.addEventListener('click', () => {
    dismissedPlaceId = place.id;
    root.innerHTML = '';
  });
}

function hideOverlay() {
  activePlaceId = null;
  const host = document.getElementById(HOST_ID);
  if (host?.shadowRoot) {
    host.shadowRoot.innerHTML = '';
  }
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function evaluate(reason) {
  const text = `${extractTextFromUrl()} ${extractTextFromDom()}`.trim();

  if (text !== lastText) {
    lastText = text;
    dismissedPlaceId = null;
  }

  const textMatch = findTextMatch(text);
  if (textMatch) {
    renderOverlay(textMatch, 'Google Maps destination match');
    return;
  }

  const locationMatch = findLocationMatch(lastPosition);
  if (locationMatch) {
    renderOverlay(
      locationMatch.place,
      `${Math.round(locationMatch.meters)} meters away`
    );
    return;
  }

  if (activePlaceId) {
    hideOverlay();
  }
}

function observeMapsDom() {
  const observer = new MutationObserver(() => debounceEvaluate('dom'));
  observer.observe(document.body, {
    childList: true,
    subtree: true,
    characterData: true
  });

  let lastHref = window.location.href;
  window.setInterval(() => {
    if (window.location.href !== lastHref) {
      lastHref = window.location.href;
      debounceEvaluate('url');
    }
  }, 750);
}

function startGeolocation() {
  if (!navigator.geolocation) {
    return;
  }

  navigator.geolocation.watchPosition(
    (position) => {
      lastPosition = {
        latitude: position.coords.latitude,
        longitude: position.coords.longitude
      };
      evaluate('geolocation');
    },
    () => {},
    {
      enableHighAccuracy: false,
      maximumAge: 30000,
      timeout: 10000
    }
  );
}

loadPlaces();
observeMapsDom();
startGeolocation();
debounceEvaluate('startup');
