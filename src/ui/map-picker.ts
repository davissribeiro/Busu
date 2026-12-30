import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { PLANO_PILOTO_BOUNDS } from '../config/semob.ts';
import { resolveMapPoint, type GeocodedPlace } from '../core/geocoder.ts';
import type { TransitGraphIndex } from '../core/router.ts';
import { formatDistanceLabel } from '../core/schedule-utils.ts';
import { escapeHtml } from './dom.ts';
import { renderIcon } from './icons.ts';
import { DF_MAX_BOUNDS, OSM_TILE_URL, PLANO_PILOTO_CENTER } from './live-map.ts';

/**
 * Interactive Leaflet Canvas + OpenStreetMap point picker modal for selecting origin/destination
 * coordinates by tap. Displays all Plano Piloto stops on Canvas and remains fully usable offline.
 */

const QUICK_PINS = [
  { label: 'SQN 411', lat: -15.749, lon: -47.882 },
  { label: 'Min. Comunicações', lat: -15.798, lon: -47.873 },
  { label: 'Rodoviária', lat: -15.794, lon: -47.883 },
  { label: 'APCEF', lat: -15.755, lon: -47.869 },
  { label: 'Sta. Lúcia Sul', lat: -15.827, lon: -47.929 },
  { label: 'Clube Aeronáutica', lat: -15.79, lon: -47.846 },
  { label: 'UnB', lat: -15.763, lon: -47.871 },
] as const;

function clampToPlanoPiloto(lat: number, lon: number): { lat: number; lon: number } {
  return {
    lat: Math.max(PLANO_PILOTO_BOUNDS.minLat, Math.min(PLANO_PILOTO_BOUNDS.maxLat, lat)),
    lon: Math.max(PLANO_PILOTO_BOUNDS.minLon, Math.min(PLANO_PILOTO_BOUNDS.maxLon, lon)),
  };
}

export function openMapPointPicker(options: {
  title: string;
  graph: TransitGraphIndex;
  maxWalkMeters: number;
  initialPoint?: { lat: number; lon: number } | null;
  onSelect: (place: GeocodedPlace) => void;
}): void {
  const existing = document.getElementById('busu-map-picker-modal');
  existing?.remove();

  const overlay = document.createElement('div');
  overlay.id = 'busu-map-picker-modal';
  overlay.className = 'modal-backdrop';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', options.title);

  let selectedPlace: GeocodedPlace | null = null;
  let resolveSeq = 0;

  const initialLat = options.initialPoint?.lat ?? PLANO_PILOTO_CENTER[0];
  const initialLon = options.initialPoint?.lon ?? PLANO_PILOTO_CENTER[1];

  overlay.innerHTML = `
    <div class="modal-sheet modal-sheet-map">
      <div class="modal-head">
        <div>
          <h3>${escapeHtml(options.title)}</h3>
          <p class="muted small" style="margin:0.15rem 0 0;">Toque no mapa ou em uma parada para escolher o ponto</p>
        </div>
        <button type="button" class="icon-btn" data-action="close" aria-label="Fechar mapa">${renderIcon('close', 18)}</button>
      </div>

      <div class="chips picker-quick-chips" aria-label="Atalhos de região">
        ${QUICK_PINS.map(
          (pin, idx) =>
            `<button type="button" class="chip-btn" data-quick-pin="${idx}">${escapeHtml(pin.label)}</button>`,
        ).join('')}
      </div>

      <div class="picker-map-shell">
        <div id="busu-picker-leaflet" class="busu-picker-leaflet" role="application" aria-label="Mapa interativo do Plano Piloto"></div>
        <div id="busu-picker-offline" class="busu-map-offline-pill" hidden>Mapa base offline · paradas locais ativas</div>
      </div>

      <div id="busu-picker-preview" class="picker-preview">
        <span class="muted small">Toque em qualquer local do Plano Piloto.</span>
      </div>

      <div class="modal-actions">
        <button type="button" class="btn btn-secondary" data-action="close">Cancelar</button>
        <button type="button" class="btn btn-primary" id="busu-picker-confirm" disabled>Confirmar ponto</button>
      </div>
    </div>
  `;

  document.body.appendChild(overlay);

  const mapEl = overlay.querySelector<HTMLDivElement>('#busu-picker-leaflet')!;
  const offlinePill = overlay.querySelector<HTMLDivElement>('#busu-picker-offline')!;
  const preview = overlay.querySelector<HTMLDivElement>('#busu-picker-preview')!;
  const confirmBtn = overlay.querySelector<HTMLButtonElement>('#busu-picker-confirm')!;

  const canvasRenderer = L.canvas({ padding: 0.5 });
  const map = L.map(mapEl, {
    center: [initialLat, initialLon],
    zoom: options.initialPoint ? 15 : 13,
    minZoom: 11,
    maxZoom: 19,
    maxBounds: DF_MAX_BOUNDS,
    maxBoundsViscosity: 0.65,
    preferCanvas: true,
    renderer: canvasRenderer,
    zoomControl: true,
    attributionControl: true,
  });
  map.attributionControl.setPrefix(false);

  let tilesLoaded = 0;
  let tilesFailed = 0;

  const tiles = L.tileLayer(OSM_TILE_URL, {
    maxZoom: 19,
    attribution: '© OpenStreetMap',
    updateWhenIdle: true,
    keepBuffer: 2,
    crossOrigin: true,
  });

  tiles.on('tileload', () => {
    tilesLoaded += 1;
    offlinePill.hidden = true;
  });
  tiles.on('tileerror', () => {
    tilesFailed += 1;
    if (tilesLoaded === 0 && tilesFailed >= 3) {
      offlinePill.hidden = false;
    }
  });
  tiles.addTo(map);

  // Render all Plano Piloto stops lightly on Canvas so users can tap stops directly
  const stopsLayer = L.layerGroup().addTo(map);
  for (const stop of options.graph.bundle.stops) {
    L.circleMarker([stop.lat, stop.lon], {
      radius: stop.isTerminal ? 5.5 : 3.2,
      color: stop.isTerminal ? '#1d4ed8' : '#ffffff',
      weight: stop.isTerminal ? 2 : 1,
      fillColor: stop.isTerminal ? '#ffffff' : '#1d4ed8',
      fillOpacity: stop.isTerminal ? 1 : 0.72,
      renderer: canvasRenderer,
    })
      .on('click', (ev) => {
        L.DomEvent.stopPropagation(ev);
        void updateMarkerAndResolve(stop.lat, stop.lon, stop.name);
      })
      .addTo(stopsLayer);
  }

  // Selection feedback layers (pin + walk radius + nearest stop dashed line)
  const walkRadiusCircle = L.circle([initialLat, initialLon], {
    radius: options.maxWalkMeters,
    color: '#059669',
    weight: 1.5,
    dashArray: '4 4',
    fillColor: '#059669',
    fillOpacity: 0.08,
    interactive: false,
    renderer: canvasRenderer,
  }).addTo(map);

  const walkHintLine = L.polyline([], {
    color: '#059669',
    weight: 2.5,
    dashArray: '4 6',
    opacity: 0.85,
    interactive: false,
    renderer: canvasRenderer,
  }).addTo(map);

  const pickedMarker = L.marker([initialLat, initialLon], {
    icon: L.divIcon({
      className: 'busu-pin-marker busu-pin-origin',
      html: `<span class="busu-pin-bubble">${renderIcon('pin', 16)}</span>`,
      iconSize: [32, 32],
      iconAnchor: [16, 16],
    }),
    zIndexOffset: 800,
    interactive: false,
  }).addTo(map);

  let isClosed = false;

  const updateMarkerAndResolve = async (
    rawLat: number,
    rawLon: number,
    preferredLabel?: string,
    panToPoint = false,
  ) => {
    const seq = ++resolveSeq;
    const { lat, lon } = clampToPlanoPiloto(rawLat, rawLon);

    pickedMarker.setLatLng([lat, lon]);
    walkRadiusCircle.setLatLng([lat, lon]);
    walkHintLine.setLatLngs([]);

    if (panToPoint && !isClosed) {
      map.setView([lat, lon], Math.max(map.getZoom(), 15), { animate: true });
    }

    preview.innerHTML = `<span class="muted small">Identificando paradas próximas…</span>`;
    confirmBtn.disabled = true;

    const allowOnlineReverse =
      typeof navigator !== 'undefined' && navigator.onLine && !preferredLabel;

    const resolved = await resolveMapPoint(options.graph, lat, lon, {
      maxWalkMeters: options.maxWalkMeters,
      allowOnlineReverse,
    });

    if (isClosed || seq !== resolveSeq) return;

    const finalPlace: GeocodedPlace = preferredLabel
      ? { ...resolved, label: preferredLabel }
      : resolved;
    selectedPlace = finalPlace;

    // Draw dashed hint line to nearest stop if found
    const nearestStopId = finalPlace.stopIds?.[0];
    if (nearestStopId !== undefined) {
      const nearestStop = options.graph.stopById.get(nearestStopId);
      if (nearestStop) {
        walkHintLine.setLatLngs([
          [lat, lon],
          [nearestStop.lat, nearestStop.lon],
        ]);
      }
    }

    const stopHint =
      finalPlace.nearestStopMeters !== null
        ? `Parada mais próxima a ${formatDistanceLabel(finalPlace.nearestStopMeters)}`
        : `Nenhuma parada do Plano Piloto em até ${options.maxWalkMeters} m`;

    preview.innerHTML = `
      <strong>${escapeHtml(finalPlace.label)}</strong>
      <div class="muted small">${escapeHtml(stopHint)} · ${finalPlace.lat.toFixed(4)}, ${finalPlace.lon.toFixed(4)}</div>
    `;
    confirmBtn.disabled = (finalPlace.stopIds?.length ?? 0) === 0;
  };

  map.on('click', (ev: L.LeafletMouseEvent) => {
    void updateMarkerAndResolve(ev.latlng.lat, ev.latlng.lng);
  });

  const closeModal = () => {
    if (isClosed) return;
    isClosed = true;
    window.removeEventListener('keydown', onKeyDown);
    map.remove();
    overlay.remove();
  };

  const onKeyDown = (ev: KeyboardEvent) => {
    if (ev.key === 'Escape') closeModal();
  };
  window.addEventListener('keydown', onKeyDown);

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
    const quickBtn = target?.closest<HTMLElement>('[data-quick-pin]');
    if (quickBtn) {
      const idx = Number(quickBtn.getAttribute('data-quick-pin'));
      const pin = QUICK_PINS[idx];
      if (pin) {
        void updateMarkerAndResolve(pin.lat, pin.lon, pin.label, true);
      }
    }
  });

  confirmBtn.addEventListener('click', () => {
    if (selectedPlace) {
      const chosen = selectedPlace;
      closeModal();
      options.onSelect(chosen);
    }
  });

  // Ensure Leaflet computes exact viewport size after modal layout paints
  requestAnimationFrame(() => {
    if (!isClosed) {
      map.invalidateSize({ animate: false });
    }
  });

  void updateMarkerAndResolve(initialLat, initialLon);
}
