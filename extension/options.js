function sendRuntimeMessage(message) {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage(message, (response) => {
      resolve(response);
    });
  });
}

const apiBaseUrl = document.getElementById('apiBaseUrl');
const refreshMinutes = document.getElementById('refreshMinutes');
const status = document.getElementById('status');

async function load() {
  const response = await sendRuntimeMessage({ type: 'GET_SETTINGS' });
  const settings = response?.settings ?? {};
  apiBaseUrl.value = settings.apiBaseUrl ?? 'http://localhost:4000';
  refreshMinutes.value = settings.refreshMinutes ?? 5;
}

document.getElementById('save').addEventListener('click', async () => {
  const response = await sendRuntimeMessage({
    type: 'SAVE_SETTINGS',
    settings: {
      apiBaseUrl: apiBaseUrl.value,
      refreshMinutes: Number(refreshMinutes.value)
    }
  });

  status.textContent = response?.ok ? 'Saved' : response?.error || 'Save failed';
});

load();

