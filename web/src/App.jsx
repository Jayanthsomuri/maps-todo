import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Circle,
  Crosshair,
  MapPin,
  Plus,
  RefreshCw,
  Save,
  Search,
  Trash2
} from 'lucide-react';
import { api } from './api.js';

const emptyDraft = {
  name: '',
  address: '',
  latitude: '',
  longitude: '',
  radiusMeters: 250,
  searchTerms: '',
  items: []
};

function placeToDraft(place) {
  if (!place) {
    return { ...emptyDraft, items: [] };
  }

  return {
    name: place.name ?? '',
    address: place.address ?? '',
    latitude: place.latitude ?? '',
    longitude: place.longitude ?? '',
    radiusMeters: place.radiusMeters ?? 250,
    searchTerms: (place.searchTerms ?? []).join(', '),
    items: place.items ?? []
  };
}

function splitTerms(value) {
  return String(value ?? '')
    .split(/[\n,]/g)
    .map((term) => term.trim())
    .filter(Boolean);
}

function draftToPayload(draft, includeItems = false) {
  const payload = {
    name: draft.name,
    address: draft.address,
    latitude: draft.latitude === '' ? null : Number(draft.latitude),
    longitude: draft.longitude === '' ? null : Number(draft.longitude),
    radiusMeters: Number(draft.radiusMeters),
    searchTerms: splitTerms(draft.searchTerms)
  };

  if (includeItems) {
    payload.items = draft.items.map((item, index) => ({
      text: item.text,
      completed: item.completed,
      sortOrder: item.sortOrder ?? index
    }));
  }

  return payload;
}

function itemKey(item) {
  return item.id || item.tempId;
}

export default function App() {
  const [places, setPlaces] = useState([]);
  const [selectedId, setSelectedId] = useState('new');
  const [draft, setDraft] = useState(emptyDraft);
  const [newItemText, setNewItemText] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);

  const selectedPlace = useMemo(
    () => places.find((place) => place.id === selectedId) ?? null,
    [places, selectedId]
  );
  const isNew = selectedId === 'new';

  async function loadPlaces() {
    setBusy(true);
    try {
      const nextPlaces = await api.listPlaces();
      setPlaces(nextPlaces);

      if (selectedId !== 'new') {
        const current = nextPlaces.find((place) => place.id === selectedId);
        if (current) {
          setDraft(placeToDraft(current));
        }
      } else if (nextPlaces.length > 0 && !draft.name) {
        setSelectedId(nextPlaces[0].id);
        setDraft(placeToDraft(nextPlaces[0]));
      }

      setStatus('Saved places loaded');
    } catch (error) {
      setStatus(error.message);
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    loadPlaces();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function selectPlace(place) {
    setSelectedId(place.id);
    setDraft(placeToDraft(place));
    setNewItemText('');
    setStatus('');
  }

  function createDraft() {
    setSelectedId('new');
    setDraft({ ...emptyDraft, items: [] });
    setNewItemText('');
    setStatus('');
  }

  function updateDraft(field, value) {
    setDraft((current) => ({
      ...current,
      [field]: value
    }));
  }

  function updateDraftItemLocal(key, patch) {
    setDraft((current) => ({
      ...current,
      items: current.items.map((item) => (
        itemKey(item) === key ? { ...item, ...patch } : item
      ))
    }));

    if (!isNew) {
      setPlaces((current) => current.map((place) => (
        place.id === selectedId
          ? {
            ...place,
            items: (place.items ?? []).map((item) => (
              itemKey(item) === key ? { ...item, ...patch } : item
            ))
          }
          : place
      )));
    }
  }

  async function savePlace() {
    setBusy(true);
    setStatus('');
    try {
      if (isNew) {
        const saved = await api.createPlace(draftToPayload(draft, true));
        setPlaces((current) => [saved, ...current]);
        setSelectedId(saved.id);
        setDraft(placeToDraft(saved));
        setStatus('Place created');
        return;
      }

      const saved = await api.updatePlace(selectedId, draftToPayload(draft));
      setPlaces((current) => current.map((place) => (
        place.id === saved.id ? saved : place
      )));
      setDraft(placeToDraft(saved));
      setStatus('Place saved');
    } catch (error) {
      setStatus(error.message);
    } finally {
      setBusy(false);
    }
  }

  async function removePlace() {
    if (isNew || !selectedPlace) {
      createDraft();
      return;
    }

    setBusy(true);
    try {
      await api.deletePlace(selectedPlace.id);
      const remaining = places.filter((place) => place.id !== selectedPlace.id);
      setPlaces(remaining);
      if (remaining.length > 0) {
        selectPlace(remaining[0]);
      } else {
        createDraft();
      }
      setStatus('Place deleted');
    } catch (error) {
      setStatus(error.message);
    } finally {
      setBusy(false);
    }
  }

  async function geocodeAddress() {
    if (!draft.address.trim()) {
      setStatus('Add an address before geocoding');
      return;
    }

    setBusy(true);
    try {
      const result = await api.geocode(draft.address);
      setDraft((current) => ({
        ...current,
        address: result.address,
        latitude: result.latitude,
        longitude: result.longitude
      }));
      setStatus('Coordinates found');
    } catch (error) {
      setStatus(error.message);
    } finally {
      setBusy(false);
    }
  }

  async function addItem(event) {
    event.preventDefault();
    const text = newItemText.trim();
    if (!text) {
      return;
    }

    if (isNew) {
      setDraft((current) => ({
        ...current,
        items: [
          ...current.items,
          {
            tempId: crypto.randomUUID(),
            text,
            completed: false,
            sortOrder: current.items.length
          }
        ]
      }));
      setNewItemText('');
      return;
    }

    setBusy(true);
    try {
      const item = await api.createItem(selectedId, { text });
      setDraft((current) => ({
        ...current,
        items: [...current.items, item]
      }));
      setPlaces((current) => current.map((place) => (
        place.id === selectedId
          ? { ...place, items: [...(place.items ?? []), item] }
          : place
      )));
      setNewItemText('');
      setStatus('Todo added');
    } catch (error) {
      setStatus(error.message);
    } finally {
      setBusy(false);
    }
  }

  async function toggleItem(item) {
    const key = itemKey(item);
    const nextCompleted = !item.completed;
    updateDraftItemLocal(key, { completed: nextCompleted });

    if (!item.id || isNew) {
      return;
    }

    try {
      const saved = await api.updateItem(selectedId, item.id, {
        completed: nextCompleted
      });
      updateDraftItemLocal(key, saved);
    } catch (error) {
      updateDraftItemLocal(key, { completed: item.completed });
      setStatus(error.message);
    }
  }

  async function persistItemText(item) {
    if (!item.id || isNew) {
      return;
    }

    try {
      const saved = await api.updateItem(selectedId, item.id, {
        text: item.text
      });
      updateDraftItemLocal(item.id, saved);
    } catch (error) {
      setStatus(error.message);
    }
  }

  async function removeItem(item) {
    const key = itemKey(item);
    setDraft((current) => ({
      ...current,
      items: current.items.filter((draftItem) => itemKey(draftItem) !== key)
    }));

    if (!isNew) {
      setPlaces((current) => current.map((place) => (
        place.id === selectedId
          ? {
            ...place,
            items: (place.items ?? []).filter((draftItem) => itemKey(draftItem) !== key)
          }
          : place
      )));
    }

    if (!item.id || isNew) {
      return;
    }

    try {
      await api.deleteItem(selectedId, item.id);
      setStatus('Todo removed');
    } catch (error) {
      setStatus(error.message);
    }
  }

  const completedCount = draft.items.filter((item) => item.completed).length;

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="sidebar-header">
          <div>
            <h1>Maps Todo</h1>
            <p>{places.length} saved places</p>
          </div>
          <button className="icon-button" type="button" onClick={loadPlaces} title="Refresh places">
            <RefreshCw size={18} />
          </button>
        </div>

        <button className="new-place-button" type="button" onClick={createDraft}>
          <Plus size={18} />
          New place
        </button>

        <div className="place-list">
          {places.map((place) => (
            <button
              className={place.id === selectedId ? 'place-row active' : 'place-row'}
              key={place.id}
              type="button"
              onClick={() => selectPlace(place)}
            >
              <MapPin size={18} />
              <span>
                <strong>{place.name}</strong>
                <small>{place.items?.length ?? 0} todos</small>
              </span>
            </button>
          ))}
        </div>
      </aside>

      <main className="editor">
        <div className="editor-toolbar">
          <div>
            <p className="eyebrow">Place note</p>
            <h2>{isNew ? 'Untitled place' : selectedPlace?.name}</h2>
          </div>
          <div className="toolbar-actions">
            <button className="secondary-button" type="button" onClick={removePlace} title="Delete place">
              <Trash2 size={18} />
              Delete
            </button>
            <button className="primary-button" type="button" onClick={savePlace} disabled={busy}>
              <Save size={18} />
              Save
            </button>
          </div>
        </div>

        <section className="details-band">
          <label>
            <span>Name</span>
            <input
              value={draft.name}
              onChange={(event) => updateDraft('name', event.target.value)}
              placeholder="Walmart"
            />
          </label>

          <label className="wide">
            <span>Address</span>
            <div className="inline-input">
              <input
                value={draft.address}
                onChange={(event) => updateDraft('address', event.target.value)}
                placeholder="702 SW 8th St, Bentonville, AR"
              />
              <button type="button" onClick={geocodeAddress} title="Find coordinates">
                <Crosshair size={18} />
              </button>
            </div>
          </label>

          <label>
            <span>Latitude</span>
            <input
              value={draft.latitude}
              onChange={(event) => updateDraft('latitude', event.target.value)}
              placeholder="36.365"
            />
          </label>

          <label>
            <span>Longitude</span>
            <input
              value={draft.longitude}
              onChange={(event) => updateDraft('longitude', event.target.value)}
              placeholder="-94.212"
            />
          </label>

          <label>
            <span>Radius meters</span>
            <input
              type="number"
              min="25"
              max="10000"
              value={draft.radiusMeters}
              onChange={(event) => updateDraft('radiusMeters', event.target.value)}
            />
          </label>

          <label className="wide">
            <span>Maps search terms</span>
            <textarea
              value={draft.searchTerms}
              onChange={(event) => updateDraft('searchTerms', event.target.value)}
              placeholder="walmart, walmart supercenter, grocery pickup"
              rows="3"
            />
          </label>
        </section>

        <section className="notepad">
          <div className="notepad-header">
            <div>
              <p className="eyebrow">Todo list</p>
              <h3>{completedCount} of {draft.items.length} done</h3>
            </div>
            <Search size={18} />
          </div>

          <form className="add-item-form" onSubmit={addItem}>
            <input
              value={newItemText}
              onChange={(event) => setNewItemText(event.target.value)}
              placeholder="buy milk, return package"
            />
            <button type="submit">
              <Plus size={18} />
              Add
            </button>
          </form>

          <div className="todo-list">
            {draft.items.map((item) => (
              <div className="todo-row" key={itemKey(item)}>
                <button type="button" onClick={() => toggleItem(item)} title="Toggle todo">
                  {item.completed ? <Check size={18} /> : <Circle size={18} />}
                </button>
                <input
                  className={item.completed ? 'completed' : ''}
                  value={item.text}
                  onBlur={() => persistItemText(item)}
                  onChange={(event) => updateDraftItemLocal(itemKey(item), {
                    text: event.target.value
                  })}
                />
                <button type="button" onClick={() => removeItem(item)} title="Delete todo">
                  <Trash2 size={16} />
                </button>
              </div>
            ))}

            {draft.items.length === 0 && (
              <p className="empty-state">No todos for this place yet.</p>
            )}
          </div>
        </section>

        <div className="status-bar">
          <span>{busy ? 'Working...' : status}</span>
        </div>
      </main>
    </div>
  );
}
