# Maps Todo Reminder Extension

Load this folder as an unpacked extension from `chrome://extensions`.

The extension does three things:

1. The background service worker refreshes `/places` from the API and stores the response in `chrome.storage.local`.
2. The content script runs on `https://www.google.com/maps/*`.
3. The content script matches Google Maps URL or panel text against saved place names, addresses, and search terms. It also watches browser geolocation and compares coordinates with each place radius.

The overlay is implemented with a small shadow-DOM renderer so this folder can be loaded directly without a build step.

