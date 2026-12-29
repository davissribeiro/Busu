import { PLANO_PILOTO_BOUNDS } from '../config/semob.ts';
import { resolveMapPoint, type GeocodedPlace } from '../core/geocoder.ts';
import type { TransitGraphIndex } from '../core/router.ts';
import { escapeHtml } from './dom.ts';

/**
 * Interactive offline-first Plano Piloto schematic map modal for selecting origin/destination
 * coordinates by tap. Designed as a clean drop-in seam for Etapa 7 (Leaflet/MapLibre live map).
 */

const MAP_BOUNDS = {
  minLat: -15.848,
  maxLat: -15.728,
  minLon: -47.946,
  maxLon: -47.835,
};

const QUICK_PINS = [
  { label: 'SQN 411', lat: -15.749, lon: -47.882 },
  { label: 'APCEF', lat: -15.755, lon: -47.869 },
  { label: 'UnB', lat: -15.763, lon: -47.871 },
  { label: 'Rodoviária', lat: -15.794, lon: -47.883 },
  { label: 'Esplanada / Min. Com.', lat: -15.798, lon: -47.873 },
  { label: 'Clube Aeronáutica', lat: -15.79, lon: -47.846 },
  { label: 'Sta. Lúcia Sul', lat: -15.827, lon: -47.929 },
  { label: 'Term. Asa Sul', lat: -15.836, lon: -47.933 },
  { label: 'Term. Asa Norte', lat: -15.736, lon: -47.907 },
] as const;

const VIEW_W = 340;
const VIEW_H = 380;

function projectToSvg(lat: number, lon: number): { x: number; y: number } {
  const x = ((lon - MAP_BOUNDS.minLon) / (MAP_BOUNDS.maxLon - MAP_BOUNDS.minLon)) * VIEW_W;
  const y = ((MAP_BOUNDS.maxLat - lat) / (MAP_BOUNDS.maxLat - MAP_BOUNDS.minLat)) * VIEW_H;
  return { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 };
}

function unprojectFromSvg(x: number, y: number): { lat: number; lon: number } {
  const lon = MAP_BOUNDS.minLon + (x / VIEW_W) * (MAP_BOUNDS.maxLon - MAP_BOUNDS.minLon);
  const lat = MAP_BOUNDS.maxLat - (y / VIEW_H) * (MAP_BOUNDS.maxLat - MAP_BOUNDS.minLat);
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
  let pinCoords = options.initialPoint ?? { lat: -15.79385, lon: -47.8825 };

  // Build schematic stop dots from Plano Piloto bundle
  const stopDots = options.graph.bundle.stops
    .map((s) => {
      const pt = projectToSvg(s.lat, s.lon);
      if (pt.x < 0 || pt.x > VIEW_W || pt.y < 0 || pt.y > VIEW_H) return '';
      const r = s.isTerminal ? 4.2 : 1.7;
      const cls = s.isTerminal ? 'map-stop-terminal' : 'map-stop-dot';
      return `<circle cx="${pt.x}" cy="${pt.y}" r="${r}" class="${cls}" />`;
    })
    .join('');

  const quickPinMarkup = QUICK_PINS.map((pin) => {
    const pt = projectToSvg(pin.lat, pin.lon);
    const alignLeft = pt.x > VIEW_W - 125;
    const tx = alignLeft ? pt.x - 7 : pt.x + 7;
    const anchor = alignLeft ? 'end' : 'start';
    return `
      <g class="map-quick-pin" data-lat="${pin.lat}" data-lon="${pin.lon}">
        <circle cx="${pt.x}" cy="${pt.y}" r="5" class="map-pin-dot" />
        <text x="${tx}" y="${pt.y + 3}" text-anchor="${anchor}" class="map-pin-label">${escapeHtml(pin.label)}</text>
      </g>
    `;
  }).join('');

  overlay.innerHTML = `
    <div class="modal-sheet">
      <div class="modal-head">
        <div>
          <h3>${escapeHtml(options.title)}</h3>
          <p class="muted small">Toque em qualquer ponto do Plano Piloto para selecionar</p>
        </div>
        <button type="button" class="icon-btn" data-action="close" aria-label="Fechar mapa">✕</button>
      </div>

      <div class="schematic-map-wrap">
        <svg id="busu-schematic-svg" viewBox="0 0 ${VIEW_W} ${VIEW_H}" class="schematic-map" role="img" aria-label="Mapa esquemático do Plano Piloto">
          <rect x="0" y="0" width="${VIEW_W}" height="${VIEW_H}" class="map-bg" rx="12" />
          <!-- Eixo Rodoviário (Asa Norte -> Asa Sul) -->
          <path d="M 155 18 Q 190 190 55 352" class="map-axis-main" fill="none" />
          <!-- Eixo Monumental (Oeste -> Esplanada -> Lago) -->
          <path d="M 14 148 L 280 228" class="map-axis-monumental" fill="none" />
          ${stopDots}
          ${quickPinMarkup}
          <g id="busu-picked-marker">
            <circle cx="0" cy="0" r="10" class="map-picked-halo" />
            <circle cx="0" cy="0" r="5" class="map-picked-core" />
          </g>
        </svg>
      </div>

      <div id="busu-picker-preview" class="picker-preview">
        <span class="muted small">Toque no mapa ou em um ponto de referência acima.</span>
      </div>

      <div class="modal-actions">
        <button type="button" class="btn btn-secondary" data-action="close">Cancelar</button>
        <button type="button" class="btn btn-primary" id="busu-picker-confirm" disabled>Confirmar ponto</button>
      </div>
    </div>
  `;

  document.body.appendChild(overlay);

  const svg = overlay.querySelector<SVGSVGElement>('#busu-schematic-svg')!;
  const marker = overlay.querySelector<SVGGElement>('#busu-picked-marker')!;
  const preview = overlay.querySelector<HTMLDivElement>('#busu-picker-preview')!;
  const confirmBtn = overlay.querySelector<HTMLButtonElement>('#busu-picker-confirm')!;

  const updateMarkerAndResolve = async (lat: number, lon: number) => {
    pinCoords = { lat, lon };
    const pt = projectToSvg(lat, lon);
    marker.setAttribute('transform', `translate(${pt.x}, ${pt.y})`);
    preview.innerHTML = `<span class="muted small">Identificando paradas próximas…</span>`;
    confirmBtn.disabled = true;

    const resolved = await resolveMapPoint(options.graph, lat, lon, {
      maxWalkMeters: options.maxWalkMeters,
      allowOnlineReverse: false,
    });
    selectedPlace = resolved;

    const stopHint =
      resolved.nearestStopMeters !== null
        ? `Parada mais próxima a ${resolved.nearestStopMeters} m`
        : 'Nenhuma parada do Plano Piloto no raio configurado';

    preview.innerHTML = `
      <strong>${escapeHtml(resolved.label)}</strong>
      <div class="muted small">${escapeHtml(stopHint)} · ${resolved.lat.toFixed(4)}, ${resolved.lon.toFixed(4)}</div>
    `;
    confirmBtn.disabled = (resolved.stopIds?.length ?? 0) === 0;
  };

  svg.addEventListener('click', (ev) => {
    const quickPin = (ev.target as Element | null)?.closest('.map-quick-pin');
    if (quickPin) {
      const lat = Number(quickPin.getAttribute('data-lat'));
      const lon = Number(quickPin.getAttribute('data-lon'));
      if (Number.isFinite(lat) && Number.isFinite(lon)) {
        void updateMarkerAndResolve(lat, lon);
        return;
      }
    }

    const rect = svg.getBoundingClientRect();
    const relX = ((ev.clientX - rect.left) / rect.width) * VIEW_W;
    const relY = ((ev.clientY - rect.top) / rect.height) * VIEW_H;
    const { lat, lon } = unprojectFromSvg(relX, relY);
    void updateMarkerAndResolve(lat, lon);
  });

  const closeModal = () => overlay.remove();
  overlay.addEventListener('click', (ev) => {
    if (ev.target === overlay) closeModal();
    const closeTrigger = (ev.target as Element | null)?.closest('[data-action="close"]');
    if (closeTrigger) closeModal();
  });

  confirmBtn.addEventListener('click', () => {
    if (selectedPlace) {
      options.onSelect(selectedPlace);
      closeModal();
    }
  });

  void updateMarkerAndResolve(pinCoords.lat, pinCoords.lon);
}
