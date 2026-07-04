function sendRuntimeMessage(message) {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage(message, (response) => {
      resolve(response);
    });
  });
}

const summary = document.getElementById('summary');

function render(cache) {
  const count = cache?.places?.length ?? 0;
  const fetchedAt = cache?.fetchedAt ? new Date(cache.fetchedAt).toLocaleString() : 'never';
  const error = cache?.error ? ` Last error: ${cache.error}` : '';
  summary.textContent = `${count} places cached. Last refresh: ${fetchedAt}.${error}`;
}

async function load() {
  const response = await sendRuntimeMessage({ type: 'GET_PLACES' });
  render(response?.cache);
}

document.getElementById('refresh').addEventListener('click', async () => {
  summary.textContent = 'Refreshing...';
  const response = await sendRuntimeMessage({ type: 'REFRESH_PLACES' });
  render(response?.cache);
});

load();

