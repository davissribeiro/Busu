import {
  searchPlaces,
  searchPlacesOffline,
  type GeocodedPlace,
} from '../core/geocoder.ts';
import type { TransitGraphIndex } from '../core/router.ts';
import { formatDistanceLabel } from '../core/schedule-utils.ts';
import type { MapStylePreference, SavedPlace } from '../types/user.ts';
import { escapeHtml } from './dom.ts';
import { renderIcon } from './icons.ts';
import { openMapPointPicker } from './map-picker.ts';

export interface SavePlaceModalResult {
  id?: string;
  label: string;
  kind: SavedPlace['kind'];
  lat: number;
  lon: number;
  address?: string;
}

export interface SavePlaceModalOptions {
  graph: TransitGraphIndex;
  maxWalkMeters: number;
  mapStyle: MapStylePreference;
  favoriteStopIds: ReadonlySet<number>;
  initialKind: SavedPlace['kind'];
  existingPlace?: SavedPlace | null;
  isOnline: boolean;
  onSave: (result: SavePlaceModalResult) => void;
}

function defaultLabelForKind(kind: SavedPlace['kind']): string {
  if (kind === 'home') return 'Casa';
  if (kind === 'work') return 'Trabalho';
  return '';
}

/**
 * Modal for saving or editing a place with a custom free-text nickname (Casa, Trabalho,
 * Academia, etc.) and choosing the location via text search OR interactive map tap.
 */
export function openSavePlaceModal(options: SavePlaceModalOptions): void {
  const existingModal = document.getElementById('busu-save-place-modal');
  existingModal?.remove();

  const initialKind: SavedPlace['kind'] = options.existingPlace?.kind ?? options.initialKind;
  let selectedKind: SavedPlace['kind'] = initialKind;
  let selectedLocation: {
    lat: number;
    lon: number;
    address: string;
    nearestStopMeters: number | null;
  } | null = options.existingPlace
    ? {
        lat: options.existingPlace.lat,
        lon: options.existingPlace.lon,
        address:
          options.existingPlace.address ??
          `${options.existingPlace.lat.toFixed(4)}, ${options.existingPlace.lon.toFixed(4)}`,
        nearestStopMeters: null,
      }
    : null;

  let suggestions: GeocodedPlace[] = [];
  let searchTimer: number | null = null;
  let isClosed = false;

  const initialLabel = options.existingPlace?.label ?? defaultLabelForKind(initialKind);
  const title = options.existingPlace
    ? 'Editar lugar salvo'
    : initialKind === 'home'
      ? 'Salvar Casa'
      : initialKind === 'work'
        ? 'Salvar Trabalho'
        : 'Salvar lugar favorito';

  const overlay = document.createElement('div');
  overlay.id = 'busu-save-place-modal';
  overlay.className = 'modal-backdrop';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', title);

  overlay.innerHTML = `
    <div class="modal-sheet">
      <div class="modal-head">
        <div>
          <h3>${escapeHtml(title)}</h3>
          <p class="muted small" style="margin:0.15rem 0 0;">Dê um apelido livre para encontrar este lugar na busca de rotas</p>
        </div>
        <button type="button" class="icon-btn" data-action="close" aria-label="Fechar janela">${renderIcon('close', 18)}</button>
      </div>

      <div class="field-group">
        <span class="field-label">Tipo</span>
        <div class="segmented" role="group" aria-label="Categoria do lugar" style="width:fit-content;">
          <button type="button" class="${selectedKind === 'home' ? 'active' : ''}" data-kind-choice="home">Casa</button>
          <button type="button" class="${selectedKind === 'work' ? 'active' : ''}" data-kind-choice="work">Trabalho</button>
          <button type="button" class="${selectedKind === 'favorite' ? 'active' : ''}" data-kind-choice="favorite">Apelido livre</button>
        </div>
      </div>

      <div class="field-group">
        <label class="field-label" for="busu-place-label-input">Nome ou apelido</label>
        <input
          id="busu-place-label-input"
          class="text-input"
          type="text"
          maxlength="50"
          placeholder="Ex.: Casa, Academia, UnB, Casa da mãe…"
          value="${escapeHtml(initialLabel)}"
        />
      </div>

      <div class="field-group">
        <label class="field-label" for="busu-place-address-input">Endereço ou ponto na área coberta</label>
        <div class="input-row">
          <input
            id="busu-place-address-input"
            class="text-input"
            type="text"
            autocomplete="off"
            placeholder="Digite quadra, bairro, aeroporto ou local…"
            value="${escapeHtml(selectedLocation?.address ?? '')}"
          />
          <button type="button" class="btn btn-secondary" data-action="pick-location-map" style="white-space:nowrap;flex-shrink:0;">
            ${renderIcon('map', 16)}<span>Mapa</span>
          </button>
        </div>
        <div class="suggestions-menu" id="busu-place-suggestions" hidden></div>
      </div>

      <div id="busu-place-picked-preview" class="picker-preview"></div>

      <div class="modal-actions">
        <button type="button" class="btn btn-secondary" data-action="close">Cancelar</button>
        <button type="button" class="btn btn-primary" id="busu-place-save-btn" disabled>Salvar lugar</button>
      </div>
    </div>
  `;

  document.body.appendChild(overlay);

  const labelInput = overlay.querySelector<HTMLInputElement>('#busu-place-label-input')!;
  const addressInput = overlay.querySelector<HTMLInputElement>('#busu-place-address-input')!;
  const suggestionsMenu = overlay.querySelector<HTMLDivElement>('#busu-place-suggestions')!;
  const previewEl = overlay.querySelector<HTMLDivElement>('#busu-place-picked-preview')!;
  const saveBtn = overlay.querySelector<HTMLButtonElement>('#busu-place-save-btn')!;

  const syncSaveState = () => {
    const hasLabel = labelInput.value.trim().length > 0;
    saveBtn.disabled = !(hasLabel && selectedLocation !== null);

    if (selectedLocation) {
      const stopNote =
        selectedLocation.nearestStopMeters !== null
          ? ` · parada mais próxima a ${formatDistanceLabel(selectedLocation.nearestStopMeters)}`
          : '';
      previewEl.innerHTML = `
        <div class="inline-meta" style="color:var(--ok);font-weight:700;font-size:0.82rem;">
          ${renderIcon('check', 15)}<span>Local selecionado</span>
        </div>
        <div class="small" style="margin-top:0.15rem;"><strong>${escapeHtml(selectedLocation.address)}</strong></div>
        <div class="xs muted mono">${selectedLocation.lat.toFixed(4)}, ${selectedLocation.lon.toFixed(4)}${escapeHtml(stopNote)}</div>
      `;
    } else {
      previewEl.innerHTML = `<span class="muted small">Busque um endereço acima ou toque em <strong>Mapa</strong> para escolher o ponto.</span>`;
    }
  };

  const renderSuggestions = () => {
    if (suggestions.length === 0) {
      suggestionsMenu.innerHTML = '';
      suggestionsMenu.hidden = true;
      return;
    }
    suggestionsMenu.hidden = false;
    suggestionsMenu.innerHTML = suggestions
      .map(
        (item, idx) => `
          <button type="button" class="suggestion-item" data-pick-place-idx="${idx}">
            <span class="list-item-main">
              <span class="list-item-title">${escapeHtml(item.label)}</span>
              <span class="list-item-sub">${escapeHtml(item.subtitle)}${item.nearestStopMeters !== null ? ` · parada a ${item.nearestStopMeters} m` : ''}</span>
            </span>
            <span class="xs muted">${item.source === 'offline' ? 'Offline' : 'Mapa'}</span>
          </button>
        `,
      )
      .join('');
  };

  const closeModal = () => {
    if (isClosed) return;
    isClosed = true;
    if (searchTimer !== null) window.clearTimeout(searchTimer);
    window.removeEventListener('keydown', onKeyDown);
    overlay.remove();
  };

  const onKeyDown = (ev: KeyboardEvent) => {
    if (ev.key === 'Escape' && !document.getElementById('busu-map-picker-modal')) {
      closeModal();
    }
  };
  window.addEventListener('keydown', onKeyDown);

  labelInput.addEventListener('input', syncSaveState);

  addressInput.addEventListener('input', () => {
    const q = addressInput.value.trim();
    selectedLocation = null;
    syncSaveState();

    if (!q) {
      suggestions = [];
      renderSuggestions();
      return;
    }

    suggestions = searchPlacesOffline(options.graph, q, {
      limit: 6,
      maxWalkMeters: options.maxWalkMeters,
    });
    renderSuggestions();

    if (searchTimer !== null) window.clearTimeout(searchTimer);
    if (options.isOnline && q.length >= 3) {
      searchTimer = window.setTimeout(async () => {
        const enriched = await searchPlaces(options.graph, q, {
          limit: 6,
          allowOnline: true,
          maxWalkMeters: options.maxWalkMeters,
        });
        if (!isClosed && addressInput.value.trim() === q) {
          suggestions = enriched;
          renderSuggestions();
        }
      }, 260);
    }
  });

  overlay.addEventListener('click', (ev) => {
    if (ev.target === overlay) {
      closeModal();
      return;
    }
    const target = ev.target as Element | null;
    if (target?.closest('[data-action="close"]')) {
      closeModal();
      return;
    }

    const kindBtn = target?.closest<HTMLElement>('[data-kind-choice]');
    if (kindBtn) {
      const nextKind = kindBtn.getAttribute('data-kind-choice') as SavedPlace['kind'];
      const currentVal = labelInput.value.trim();
      const prevDefault = defaultLabelForKind(selectedKind);
      selectedKind = nextKind;
      overlay.querySelectorAll<HTMLElement>('[data-kind-choice]').forEach((b) => {
        b.classList.toggle('active', b.getAttribute('data-kind-choice') === nextKind);
      });
      if (!currentVal || currentVal === prevDefault || currentVal === 'Casa' || currentVal === 'Trabalho') {
        labelInput.value = defaultLabelForKind(nextKind);
      }
      syncSaveState();
      return;
    }

    const pickBtn = target?.closest<HTMLElement>('[data-pick-place-idx]');
    if (pickBtn) {
      const idx = Number(pickBtn.getAttribute('data-pick-place-idx'));
      const item = suggestions[idx];
      if (item) {
        selectedLocation = {
          lat: item.lat,
          lon: item.lon,
          address: item.label,
          nearestStopMeters: item.nearestStopMeters,
        };
        addressInput.value = item.label;
        if (!labelInput.value.trim()) {
          labelInput.value = item.label;
        }
        suggestions = [];
        renderSuggestions();
        syncSaveState();
      }
      return;
    }

    if (target?.closest('[data-action="pick-location-map"]')) {
      openMapPointPicker({
        title: 'Escolher ponto no mapa',
        graph: options.graph,
        maxWalkMeters: options.maxWalkMeters,
        initialPoint: selectedLocation ? { lat: selectedLocation.lat, lon: selectedLocation.lon } : null,
        mapStyle: options.mapStyle,
        favoriteStopIds: options.favoriteStopIds,
        onSelect: (place) => {
          selectedLocation = {
            lat: place.lat,
            lon: place.lon,
            address: place.label,
            nearestStopMeters: place.nearestStopMeters,
          };
          addressInput.value = place.label;
          if (!labelInput.value.trim()) {
            labelInput.value = place.label;
          }
          suggestions = [];
          renderSuggestions();
          syncSaveState();
        },
      });
    }
  });

  saveBtn.addEventListener('click', () => {
    const label = labelInput.value.trim();
    if (!label || !selectedLocation) return;
    const result: SavePlaceModalResult = {
      id: options.existingPlace?.id,
      label,
      kind: selectedKind,
      lat: selectedLocation.lat,
      lon: selectedLocation.lon,
      address: selectedLocation.address,
    };
    closeModal();
    options.onSave(result);
  });

  syncSaveState();
  requestAnimationFrame(() => {
    if (!isClosed) {
      if (selectedKind === 'favorite' && !labelInput.value.trim()) {
        labelInput.focus();
      } else {
        addressInput.focus();
      }
    }
  });
}
