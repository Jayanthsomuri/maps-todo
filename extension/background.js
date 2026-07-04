const CACHE_KEY = 'mapsTodoPlacesCache';
const SETTINGS_KEY = 'mapsTodoSettings';
const REFRESH_ALARM = 'mapsTodoRefreshPlaces';
const DEFAULT_SETTINGS = {
  apiBaseUrl: 'http://localhost:4000',
  refreshMinutes: 5
};

async function getSettings() {
  const stored = await chrome.storage.local.get(SETTINGS_KEY);
  return {
    ...DEFAULT_SETTINGS,
    ...(stored[SETTINGS_KEY] ?? {})
  };
}

function normalizeApiBaseUrl(value) {
  return String(value || DEFAULT_SETTINGS.apiBaseUrl).replace(/\/+$/g, '');
}

async function saveSettings(settings) {
  const nextSettings = {
    ...DEFAULT_SETTINGS,
    ...settings,
    apiBaseUrl: normalizeApiBaseUrl(settings.apiBaseUrl),
    refreshMinutes: Math.max(0.5, Number(settings.refreshMinutes || 5))
  };

  await chrome.storage.local.set({ [SETTINGS_KEY]: nextSettings });
  await ensureAlarm(nextSettings);
  return nextSettings;
}

async function ensureAlarm(settings = null) {
  const activeSettings = settings ?? await getSettings();
  await chrome.alarms.create(REFRESH_ALARM, {
    periodInMinutes: Math.max(0.5, Number(activeSettings.refreshMinutes || 5))
  });
}

async function fetchPlaces() {
  const settings = await getSettings();
  const apiBaseUrl = normalizeApiBaseUrl(settings.apiBaseUrl);

  try {
    const response = await fetch(`${apiBaseUrl}/places`, {
      headers: {
        Accept: 'application/json'
      }
    });

    if (!response.ok) {
      throw new Error(`API returned ${response.status}`);
    }

    const places = await response.json();
    const cache = {
      places,
      fetchedAt: new Date().toISOString(),
      error: null
    };

    await chrome.storage.local.set({ [CACHE_KEY]: cache });
    return cache;
  } catch (error) {
    const existing = await chrome.storage.local.get(CACHE_KEY);
    const cache = {
      ...(existing[CACHE_KEY] ?? { places: [] }),
      error: error.message,
      failedAt: new Date().toISOString()
    };

    await chrome.storage.local.set({ [CACHE_KEY]: cache });
    return cache;
  }
}

async function getCachedPlaces() {
  const stored = await chrome.storage.local.get(CACHE_KEY);
  return stored[CACHE_KEY] ?? {
    places: [],
    fetchedAt: null,
    error: null
  };
}

chrome.runtime.onInstalled.addListener(() => {
  getSettings()
    .then(saveSettings)
    .then(fetchPlaces);
});

chrome.runtime.onStartup.addListener(() => {
  ensureAlarm().then(fetchPlaces);
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === REFRESH_ALARM) {
    fetchPlaces();
  }
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type === 'GET_PLACES') {
    getCachedPlaces().then((cache) => sendResponse({ ok: true, cache }));
    return true;
  }

  if (message?.type === 'REFRESH_PLACES') {
    fetchPlaces().then((cache) => sendResponse({ ok: true, cache }));
    return true;
  }

  if (message?.type === 'GET_SETTINGS') {
    getSettings().then((settings) => sendResponse({ ok: true, settings }));
    return true;
  }

  if (message?.type === 'SAVE_SETTINGS') {
    saveSettings(message.settings ?? {})
      .then((settings) => sendResponse({ ok: true, settings }))
      .catch((error) => sendResponse({ ok: false, error: error.message }));
    return true;
  }

  return false;
});

ensureAlarm();

