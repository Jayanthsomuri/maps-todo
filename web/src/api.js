const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:4000';

async function request(path, options = {}) {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers ?? {})
    },
    ...options
  });

  if (response.status === 204) {
    return null;
  }

  const payload = await response.json().catch(() => null);

  if (!response.ok) {
    throw new Error(payload?.error || `Request failed with ${response.status}`);
  }

  return payload;
}

export const api = {
  listPlaces() {
    return request('/places');
  },
  createPlace(place) {
    return request('/places', {
      method: 'POST',
      body: JSON.stringify(place)
    });
  },
  updatePlace(id, place) {
    return request(`/places/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(place)
    });
  },
  deletePlace(id) {
    return request(`/places/${id}`, {
      method: 'DELETE'
    });
  },
  createItem(placeId, item) {
    return request(`/places/${placeId}/items`, {
      method: 'POST',
      body: JSON.stringify(item)
    });
  },
  updateItem(placeId, itemId, item) {
    return request(`/places/${placeId}/items/${itemId}`, {
      method: 'PATCH',
      body: JSON.stringify(item)
    });
  },
  deleteItem(placeId, itemId) {
    return request(`/places/${placeId}/items/${itemId}`, {
      method: 'DELETE'
    });
  },
  geocode(address) {
    return request(`/geocode?address=${encodeURIComponent(address)}`);
  }
};

