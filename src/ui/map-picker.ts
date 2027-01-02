import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { PLANO_PILOTO_BOUNDS } from '../config/semob.ts';
import { resolveMapPoint, type GeocodedPlace } from '../core/geocoder.ts';
import {
  computeStopDotStyle,
  getMapTileConfig,
  type StopMarkerRole,
} from '../core/map-geometry.ts';
import type { TransitGraphIndex } from '../core/router.ts';
import { formatDistanceLabel } from '../core/schedule-utils.ts';
import type { MapStylePreference } from '../types/user.ts';
import { escapeHtml } from './dom.ts';
import { renderIcon } from './icons.ts';
import { DF_MAX_BOUNDS, FAVORITE_STOP_COLOR, PLANO_PILOTO_CENTER } from './live-map.ts';

/**
 * Interactive Leaflet Canvas point picker modal for selecting origin/destination
 * coordinates by tap. Supports Carto Voyager / OSM styles, zoom-adaptive stops,
 * favorite stop highlights, and remains fully usable offline.
 */

const QUICK_PINS = [
  { label: 'Rodoviária', lat: -15.79385, lon: -47.8825 },
  { label: 'SQN 411', lat: -15.749, lon: -47.882 },
  { label: 'Cruzeiro Novo', lat: -15.7975, lon: -47.9378 },
  { label: 'Sudoeste', lat: -15.7995, lon: -47.9235 },
  { label: 'Aeroporto', lat: -15.8699, lon: -47.92178 },
  { label: 'Iguatemi', lat: -15.7192, lon: -47.884 },
  { label: 'Feira Importados', lat: -15.8035, lon: -47.9535 },
  { label: 'Granja do Torto', lat: -15.7065, lon: -47.9118 },
] as const;

export function clampToCoverageArea(lat: number, lon: number): { lat: number; lon: number } {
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
  mapStyle?: MapStylePreference;
  favoriteStopIds?: ReadonlySet<number>;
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
        <div id="busu-picker-leaflet" class="busu-picker-leaflet" role="application" aria-label="Mapa interativo da área coberta"></div>
        <div id="busu-picker-offline" class="busu-map-offline-pill" hidden>Mapa base offline · paradas locais ativas</div>
      </div>

      <div id="busu-picker-preview" class="picker-preview">
        <span class="muted small">Toque em qualquer local da área coberta (Plano Piloto e entorno).</span>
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

  const tileCfg = getMapTileConfig(options.mapStyle ?? 'minimal');
  const tileOpts: L.TileLayerOptions = {
    maxZoom: tileCfg.maxZoom,
    attribution: tileCfg.attribution,
    updateWhenIdle: true,
    keepBuffer: 2,
    crossOrigin: true,
  };
  if (tileCfg.subdomains) {
    tileOpts.subdomains = tileCfg.subdomains;
  }

  const tiles = L.tileLayer(tileCfg.url, tileOpts);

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

  // Render all Plano Piloto stops lightly on Canvas with zoom-adaptive radii & favorite highlight
  const stopsLayer = L.layerGroup().addTo(map);
  const favoriteStopIds = options.favoriteStopIds ?? new Set<number>();
  const stopDots: Array<{ marker: L.CircleMarker; halo?: L.CircleMarker; role: StopMarkerRole }> = [];
  const priorityMarkers: L.CircleMarker[] = [];

  for (const stop of options.graph.bundle.stops) {
    const isFav = favoriteStopIds.has(stop.id);
    const role: StopMarkerRole = isFav ? 'favorite' : stop.isTerminal ? 'terminal' : 'intermediate';
    const spec = computeStopDotStyle(map.getZoom(), role);

    let halo: L.CircleMarker | undefined;
    if (isFav) {
      halo = L.circleMarker([stop.lat, stop.lon], {
        radius: spec.haloRadius,
        color: FAVORITE_STOP_COLOR,
        weight: 1.2,
        fillColor: FAVORITE_STOP_COLOR,
        fillOpacity: 0.22,
        interactive: false,
        renderer: canvasRenderer,
      }).addTo(stopsLayer);
    }

    const marker = L.circleMarker([stop.lat, stop.lon], {
      radius: spec.radius,
      color: isFav ? '#ffffff' : stop.isTerminal ? '#1d4ed8' : '#ffffff',
      weight: spec.weight,
      fillColor: isFav ? FAVORITE_STOP_COLOR : stop.isTerminal ? '#ffffff' : '#1d4ed8',
      fillOpacity: isFav || stop.isTerminal ? 1 : 0.72,
      renderer: canvasRenderer,
    })
      .on('click', (ev) => {
        L.DomEvent.stopPropagation(ev);
        void updateMarkerAndResolve(stop.lat, stop.lon, stop.name);
      })
      .addTo(stopsLayer);

    stopDots.push({ marker, halo, role });
    if (isFav || stop.isTerminal) {
      priorityMarkers.push(marker);
    }
  }

  for (const m of priorityMarkers) {
    m.bringToFront();
  }

  map.on('zoomend', () => {
    const zoom = map.getZoom();
    for (const item of stopDots) {
      const spec = computeStopDotStyle(zoom, item.role);
      item.marker.setRadius(spec.radius);
      item.marker.setStyle({ weight: spec.weight });
      if (item.halo) {
        item.halo.setRadius(spec.haloRadius);
      }
    }
  });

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
    const { lat, lon } = clampToCoverageArea(rawLat, rawLon);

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
        : `Nenhuma parada atendida em até ${options.maxWalkMeters} m`;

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
