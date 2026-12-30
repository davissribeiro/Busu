import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  computeBounds,
  computeStopDotStyle,
  formatBusTelemetrySummary,
  getMapTileConfig,
  MINIMAL_TILE_URL,
  OSM_TILE_URL,
  patternShapeToLatLngs,
  resolveBusHeadingDeg,
  slicePatternShape,
  type LatLngTuple,
  type StopMarkerRole,
} from '../core/map-geometry.ts';
import { snapLiveBusesToGraph, type SnappedLiveBus } from '../core/realtime-router.ts';
import {
  formatMinutesAsTime,
  type RouteOption,
  type RoutePoint,
  type TransitGraphIndex,
} from '../core/router.ts';
import { formatDistanceLabel } from '../core/schedule-utils.ts';
import type { NormalizedLiveBus } from '../types/semob.ts';
import type { TransitPattern, TransitStop } from '../types/transit.ts';
import type { MapStylePreference } from '../types/user.ts';
import { escapeHtml } from './dom.ts';
import { renderIcon } from './icons.ts';

export { getMapTileConfig, MINIMAL_TILE_URL, OSM_TILE_URL };

export const PLANO_PILOTO_CENTER: LatLngTuple = [-15.79385, -47.8825];
export const DF_MAX_BOUNDS: [LatLngTuple, LatLngTuple] = [
  [-15.95, -48.12],
  [-15.62, -47.68],
];

const LEG1_COLOR = '#1d4ed8';
const LEG2_COLOR = '#7c3aed';
const WALK_COLOR = '#64748b';
const HALO_COLOR = '#ffffff';
export const FAVORITE_STOP_COLOR = '#f59e0b';

interface TrackedStopDot {
  marker: L.CircleMarker;
  halo?: L.CircleMarker;
  role: StopMarkerRole;
}

function createPinIcon(
  content: string,
  variant: 'origin' | 'dest' | 'transfer',
  isRawHtml = false,
): L.DivIcon {
  return L.divIcon({
    className: `busu-pin-marker busu-pin-${variant}`,
    html: `<span class="busu-pin-bubble">${isRawHtml ? content : escapeHtml(content)}</span>`,
    iconSize: variant === 'transfer' ? [34, 34] : [30, 30],
    iconAnchor: variant === 'transfer' ? [17, 17] : [15, 15],
    popupAnchor: [0, -16],
  });
}

function createBusIcon(
  lineNumber: string,
  headingDeg: number | null,
  variant: 'leg1' | 'leg2',
): L.DivIcon {
  const arrowHtml =
    headingDeg !== null
      ? `<span class="busu-bus-arrow" style="transform: rotate(${Math.round(headingDeg)}deg);" aria-hidden="true">${renderIcon('navigation', 10)}</span>`
      : `<span class="busu-bus-dot" aria-hidden="true"></span>`;

  return L.divIcon({
    className: `busu-bus-marker busu-bus-${variant}`,
    html: `
      <div class="busu-bus-chip">
        ${arrowHtml}
        <span class="busu-bus-code">${escapeHtml(lineNumber)}</span>
      </div>
    `,
    iconSize: [58, 26],
    iconAnchor: [29, 13],
    popupAnchor: [0, -14],
  });
}

function buildBusPopupHtml(
  bus: NormalizedLiveBus,
  snapped: SnappedLiveBus | null,
  nextStopName: string | null,
  directionFallback?: string | null,
): string {
  const info = formatBusTelemetrySummary(bus, {
    snapped,
    nextStopName,
    directionFallback,
  });

  return `
    <div class="busu-popup">
      <div class="busu-popup-title">${renderIcon('bus', 14)}<span>${escapeHtml(info.title)}</span></div>
      <div class="busu-popup-row"><strong>${escapeHtml(info.directionLabel)}</strong></div>
      <div class="busu-popup-row">${renderIcon('gauge', 13)}<span>${escapeHtml(info.speedLabel)}</span> · ${renderIcon('radar', 13)}<span>${escapeHtml(info.signalAgeLabel)}</span></div>
      ${info.nextStopLabel ? `<div class="busu-popup-row">${renderIcon('pin', 13)}<span>${escapeHtml(info.nextStopLabel)}</span></div>` : ''}
      <div class="busu-popup-meta">${escapeHtml(info.operatorLabel)} · carro #${escapeHtml(info.vehiclePrefix)}</div>
    </div>
  `;
}

export interface LiveTransitMapOptions {
  mapStyle?: MapStylePreference;
  /** Starts with 1-finger drag locked until tapped so page scrolling is never hijacked. Default: true. */
  dragLockEnabled?: boolean;
}

export interface LiveMapRouteParams {
  graph: TransitGraphIndex;
  option: RouteOption;
  origin: RoutePoint;
  destination: RoutePoint;
  snappedBuses: readonly SnappedLiveBus[];
  rawVehicles?: readonly NormalizedLiveBus[];
  favoriteStopIds?: ReadonlySet<number>;
  fitView?: boolean;
}

export interface LiveMapLineParams {
  graph: TransitGraphIndex;
  pattern: TransitPattern;
  vehicles: readonly NormalizedLiveBus[];
  favoriteStopIds?: ReadonlySet<number>;
  fitView?: boolean;
}

/**
 * Lightweight Leaflet Canvas map optimized for Android WebView and mobile browsers.
 * Supports Carto Voyager / OSM switching, zoom-adaptive stop markers, drag-lock until tap
 * (preserving page scroll while keeping pinch zoom), favorite stop highlights, and smooth live bus updates.
 */
export class LiveTransitMap {
  private readonly hostEl: HTMLElement;
  private readonly canvasEl: HTMLDivElement;
  private readonly offlineNoticeEl: HTMLDivElement;
  private readonly dragLockBtn: HTMLButtonElement | null;
  private readonly legendEl: HTMLDivElement;
  private readonly map: L.Map;
  private readonly canvasRenderer: L.Canvas;
  private readonly routeLayer: L.LayerGroup;
  private readonly busLayer: L.LayerGroup;
  private readonly busMarkers = new Map<string, L.Marker>();
  private readonly dragLockEnabled: boolean;
  private tileLayer: L.TileLayer | null = null;
  private currentMapStyle: MapStylePreference;
  private dragLocked: boolean;
  private trackedStopDots: TrackedStopDot[] = [];
  private resizeObserver: ResizeObserver | null = null;
  private lastBounds: [LatLngTuple, LatLngTuple] | null = null;
  private tileErrorCount = 0;
  private tileLoadCount = 0;
  private destroyed = false;

  private readonly handleOutsidePointerDown = (ev: PointerEvent) => {
    if (this.destroyed || !this.dragLockEnabled || this.dragLocked) return;
    const target = ev.target as Node | null;
    if (target && !this.hostEl.contains(target)) {
      this.setDragLocked(true);
    }
  };

  constructor(hostEl: HTMLElement, options: LiveTransitMapOptions = {}) {
    this.hostEl = hostEl;
    this.currentMapStyle = options.mapStyle ?? 'minimal';
    this.dragLockEnabled = options.dragLockEnabled ?? true;
    this.dragLocked = this.dragLockEnabled;

    this.hostEl.classList.add('busu-map-host');
    this.hostEl.innerHTML = '';

    this.canvasEl = document.createElement('div');
    this.canvasEl.className = 'busu-leaflet-canvas';
    this.hostEl.appendChild(this.canvasEl);

    this.offlineNoticeEl = document.createElement('div');
    this.offlineNoticeEl.className = 'busu-map-offline-pill';
    this.offlineNoticeEl.hidden = true;
    this.offlineNoticeEl.textContent = 'Mapa base offline · traçados locais ativos';
    this.hostEl.appendChild(this.offlineNoticeEl);

    const recenterBtn = document.createElement('button');
    recenterBtn.type = 'button';
    recenterBtn.className = 'busu-map-fab';
    recenterBtn.title = 'Centralizar trajeto';
    recenterBtn.setAttribute('aria-label', 'Centralizar trajeto no mapa');
    recenterBtn.innerHTML = renderIcon('recenter', 17);
    recenterBtn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      this.fitCurrentBounds();
    });
    this.hostEl.appendChild(recenterBtn);

    if (this.dragLockEnabled) {
      const lockBtn = document.createElement('button');
      lockBtn.type = 'button';
      lockBtn.className = 'busu-map-lock-pill';
      lockBtn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        this.setDragLocked(!this.dragLocked);
      });
      this.hostEl.appendChild(lockBtn);
      this.dragLockBtn = lockBtn;
    } else {
      this.dragLockBtn = null;
    }

    this.legendEl = document.createElement('div');
    this.legendEl.className = 'busu-map-legend';
    this.hostEl.appendChild(this.legendEl);

    this.canvasRenderer = L.canvas({ padding: 0.5 });

    this.map = L.map(this.canvasEl, {
      center: PLANO_PILOTO_CENTER,
      zoom: 13,
      minZoom: 11,
      maxZoom: 19,
      maxBounds: DF_MAX_BOUNDS,
      maxBoundsViscosity: 0.65,
      preferCanvas: true,
      renderer: this.canvasRenderer,
      zoomControl: true,
      attributionControl: true,
      dragging: !this.dragLocked,
      touchZoom: true,
      scrollWheelZoom: !this.dragLocked,
      doubleClickZoom: true,
    });

    this.map.attributionControl.setPrefix(false);
    this.mountTileLayer(this.currentMapStyle);

    this.routeLayer = L.layerGroup().addTo(this.map);
    this.busLayer = L.layerGroup().addTo(this.map);

    this.map.on('zoomend', () => {
      this.refreshStopDotRadii();
    });

    if (this.dragLockEnabled) {
      this.applyDragLockState();
      this.map.on('click', () => {
        if (this.dragLocked) {
          this.setDragLocked(false);
        }
      });
      if (typeof document !== 'undefined') {
        document.addEventListener('pointerdown', this.handleOutsidePointerDown, true);
      }
    }

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => {
        if (!this.destroyed) {
          this.map.invalidateSize({ animate: false });
        }
      });
      this.resizeObserver.observe(this.hostEl);
    }
  }

  private mountTileLayer(style: MapStylePreference): void {
    if (this.tileLayer) {
      this.map.removeLayer(this.tileLayer);
      this.tileLayer = null;
    }
    this.tileLoadCount = 0;
    this.tileErrorCount = 0;
    this.offlineNoticeEl.hidden = true;

    const cfg = getMapTileConfig(style);
    const layerOpts: L.TileLayerOptions = {
      maxZoom: cfg.maxZoom,
      attribution: cfg.attribution,
      updateWhenIdle: true,
      keepBuffer: 2,
      crossOrigin: true,
    };
    if (cfg.subdomains) {
      layerOpts.subdomains = cfg.subdomains;
    }

    const tiles = L.tileLayer(cfg.url, layerOpts);

    tiles.on('tileload', () => {
      this.tileLoadCount += 1;
      if (!this.offlineNoticeEl.hidden) {
        this.offlineNoticeEl.hidden = true;
      }
    });

    tiles.on('tileerror', () => {
      this.tileErrorCount += 1;
      if (this.tileLoadCount === 0 && this.tileErrorCount >= 3) {
        this.offlineNoticeEl.hidden = false;
      }
    });

    tiles.addTo(this.map);
    this.tileLayer = tiles;
  }

  public setMapStyle(style: MapStylePreference): void {
    if (this.destroyed || style === this.currentMapStyle) return;
    this.currentMapStyle = style;
    this.mountTileLayer(style);
  }

  public isDragLocked(): boolean {
    return this.dragLocked;
  }

  public setDragLocked(locked: boolean): void {
    if (this.destroyed || !this.dragLockEnabled) return;
    this.dragLocked = locked;
    this.applyDragLockState();
  }

  private applyDragLockState(): void {
    if (this.dragLocked) {
      this.map.dragging.disable();
      this.map.scrollWheelZoom.disable();
      this.map.touchZoom.enable();
      this.hostEl.classList.add('map-drag-locked');
      this.hostEl.classList.remove('map-drag-unlocked');
    } else {
      this.map.dragging.enable();
      this.map.scrollWheelZoom.enable();
      this.map.touchZoom.enable();
      this.hostEl.classList.remove('map-drag-locked');
      this.hostEl.classList.add('map-drag-unlocked');
    }

    if (this.dragLockBtn) {
      this.dragLockBtn.classList.toggle('is-unlocked', !this.dragLocked);
      this.dragLockBtn.setAttribute('aria-pressed', String(!this.dragLocked));
      if (this.dragLocked) {
        this.dragLockBtn.innerHTML = `${renderIcon('lock', 13)}<span>Toque para mover</span>`;
        this.dragLockBtn.title = 'Toque no mapa para liberar arrasto (pinça já funciona)';
        this.dragLockBtn.setAttribute('aria-label', 'Destravar arrasto do mapa');
      } else {
        this.dragLockBtn.innerHTML = `${renderIcon('unlock', 13)}<span>Travar mapa</span>`;
        this.dragLockBtn.title = 'Travar arrasto do mapa para rolar a página';
        this.dragLockBtn.setAttribute('aria-label', 'Travar arrasto do mapa');
      }
    }
  }

  private refreshStopDotRadii(): void {
    if (this.destroyed || this.trackedStopDots.length === 0) return;
    const zoom = this.map.getZoom();
    for (const item of this.trackedStopDots) {
      const spec = computeStopDotStyle(zoom, item.role);
      item.marker.setRadius(spec.radius);
      item.marker.setStyle({ weight: spec.weight });
      if (item.halo) {
        item.halo.setRadius(spec.haloRadius);
      }
    }
  }

  private addStopMarker(params: {
    stop: TransitStop;
    color: string;
    role: StopMarkerRole;
    popupHtml: string;
  }): L.CircleMarker {
    const { stop, color, role, popupHtml } = params;
    const spec = computeStopDotStyle(this.map.getZoom(), role);
    const isFav = role === 'favorite';
    const isRinged = role === 'endpoint' || role === 'terminal';

    let halo: L.CircleMarker | undefined;
    if (isFav) {
      halo = L.circleMarker([stop.lat, stop.lon], {
        radius: spec.haloRadius,
        color: FAVORITE_STOP_COLOR,
        weight: 1.2,
        fillColor: FAVORITE_STOP_COLOR,
        fillOpacity: 0.22,
        interactive: false,
        renderer: this.canvasRenderer,
      }).addTo(this.routeLayer);
    }

    const marker = L.circleMarker([stop.lat, stop.lon], {
      radius: spec.radius,
      color: isFav ? '#ffffff' : isRinged ? color : '#ffffff',
      weight: spec.weight,
      fillColor: isFav ? FAVORITE_STOP_COLOR : isRinged ? '#ffffff' : color,
      fillOpacity: 1,
      renderer: this.canvasRenderer,
    })
      .bindPopup(popupHtml)
      .addTo(this.routeLayer);

    this.trackedStopDots.push({ marker, halo, role });
    return marker;
  }

  public getHostElement(): HTMLElement {
    return this.hostEl;
  }

  public invalidateSize(): void {
    if (this.destroyed) return;
    requestAnimationFrame(() => {
      if (!this.destroyed) {
        this.map.invalidateSize({ animate: false });
      }
    });
  }

  public fitCurrentBounds(animate = true): void {
    if (this.destroyed || !this.lastBounds) return;
    this.map.invalidateSize({ animate: false });
    this.map.fitBounds(this.lastBounds, {
      padding: [34, 34],
      maxZoom: 16,
      animate,
    });
    this.refreshStopDotRadii();
  }

  private fitBoundsAfterLayout(maxZoom: number, padding: number): void {
    if (this.destroyed || !this.lastBounds) return;
    const bounds = this.lastBounds;
    const apply = () => {
      if (this.destroyed || this.lastBounds !== bounds) return;
      this.map.invalidateSize({ animate: false });
      this.map.fitBounds(bounds, {
        padding: [padding, padding],
        maxZoom,
        animate: false,
      });
      this.refreshStopDotRadii();
    };
    apply();
    requestAnimationFrame(apply);
  }

  public focusPoint(lat: number, lon: number, zoom = 16): void {
    if (this.destroyed) return;
    this.map.setView([lat, lon], zoom, { animate: true });
  }

  public renderRoute(params: LiveMapRouteParams): void {
    if (this.destroyed) return;
    this.routeLayer.clearLayers();
    this.trackedStopDots = [];

    const { graph, option, origin, destination } = params;
    const favoriteStopIds = params.favoriteStopIds ?? new Set<number>();
    const allCoords: LatLngTuple[] = [];
    const [leg1, leg2] = option.legs;
    let hasVisibleFavoriteStop = false;

    const originLatLng: LatLngTuple = [origin.lat, origin.lon];
    const destLatLng: LatLngTuple = [destination.lat, destination.lon];
    allCoords.push(originLatLng, destLatLng);

    // 1. Walking segment: Origin -> Leg 1 boarding stop
    const leg1BoardLatLng: LatLngTuple = [leg1.boardStop.lat, leg1.boardStop.lon];
    if (option.originWalkMeters > 15) {
      L.polyline([originLatLng, leg1BoardLatLng], {
        color: WALK_COLOR,
        weight: 3.5,
        dashArray: '5 7',
        opacity: 0.9,
        renderer: this.canvasRenderer,
      })
        .bindPopup(
          `<div class="busu-popup"><div class="busu-popup-title">${renderIcon('walk', 14)}<span>Caminhada inicial</span></div><div class="busu-popup-row">${formatDistanceLabel(option.originWalkMeters)} (~${option.originWalkMin} min) até ${escapeHtml(leg1.boardStop.name)}</div></div>`,
        )
        .addTo(this.routeLayer);
    }

    // 2. Leg 1 polyline + intermediate stops
    const leg1Pattern = graph.patternById.get(leg1.patternId);
    const leg1Res = this.drawLeg(graph, leg1Pattern, leg1, LEG1_COLOR, 'Trecho 1', favoriteStopIds);
    allCoords.push(...leg1Res.coords);
    hasVisibleFavoriteStop = hasVisibleFavoriteStop || leg1Res.hasFavorite;

    // 3. Optional transfer highlight + Leg 2
    if (option.transfer && leg2) {
      const fromLatLng: LatLngTuple = [option.transfer.fromStop.lat, option.transfer.fromStop.lon];
      const toLatLng: LatLngTuple = [option.transfer.toStop.lat, option.transfer.toStop.lon];

      if (option.transfer.fromStop.id !== option.transfer.toStop.id) {
        L.polyline([fromLatLng, toLatLng], {
          color: LEG2_COLOR,
          weight: 4,
          dashArray: '4 6',
          opacity: 0.95,
          renderer: this.canvasRenderer,
        }).addTo(this.routeLayer);
      }

      const leg2Pattern = graph.patternById.get(leg2.patternId);
      const leg2Res = this.drawLeg(graph, leg2Pattern, leg2, LEG2_COLOR, 'Trecho 2', favoriteStopIds);
      allCoords.push(...leg2Res.coords);
      hasVisibleFavoriteStop = hasVisibleFavoriteStop || leg2Res.hasFavorite;

      // Highlighted transfer point marker
      const transferMid: LatLngTuple = [
        (fromLatLng[0] + toLatLng[0]) / 2,
        (fromLatLng[1] + toLatLng[1]) / 2,
      ];
      const walkNote =
        option.transfer.walkMeters > 0
          ? `Caminhada ${option.transfer.walkMeters} m (${option.transfer.walkMin} min) · `
          : 'Mesma parada · ';
      L.marker(transferMid, {
        icon: createPinIcon(renderIcon('transfer', 16), 'transfer', true),
        zIndexOffset: 500,
      })
        .bindPopup(
          `
          <div class="busu-popup">
            <div class="busu-popup-title">${renderIcon('transfer', 14)}<span>Ponto de baldeação</span></div>
            <div class="busu-popup-row">Troque da linha <strong>${escapeHtml(leg1.lineNumber)}</strong> para <strong>${escapeHtml(leg2.lineNumber)}</strong></div>
            <div class="busu-popup-row">${escapeHtml(option.transfer.fromStop.name)}${option.transfer.fromStop.id !== option.transfer.toStop.id ? ` → ${escapeHtml(option.transfer.toStop.name)}` : ''}</div>
            <div class="busu-popup-meta">${escapeHtml(walkNote)}Espera estimada: ${option.transfer.waitMin} min</div>
          </div>
          `,
        )
        .addTo(this.routeLayer);
    }

    // 4. Walking segment: Final alighting stop -> Destination
    const lastLeg = leg2 ?? leg1;
    const lastAlightLatLng: LatLngTuple = [lastLeg.alightStop.lat, lastLeg.alightStop.lon];
    if (option.destWalkMeters > 15) {
      L.polyline([lastAlightLatLng, destLatLng], {
        color: WALK_COLOR,
        weight: 3.5,
        dashArray: '5 7',
        opacity: 0.9,
        renderer: this.canvasRenderer,
      })
        .bindPopup(
          `<div class="busu-popup"><div class="busu-popup-title">${renderIcon('walk', 14)}<span>Caminhada final</span></div><div class="busu-popup-row">${formatDistanceLabel(option.destWalkMeters)} (~${option.destWalkMin} min) até ${escapeHtml(destination.label)}</div></div>`,
        )
        .addTo(this.routeLayer);
    }

    // 5. Origin & Destination pins
    L.marker(originLatLng, { icon: createPinIcon('A', 'origin'), zIndexOffset: 600 })
      .bindPopup(
        `<div class="busu-popup"><div class="busu-popup-title">Origem</div><div class="busu-popup-row">${escapeHtml(origin.label)}</div></div>`,
      )
      .addTo(this.routeLayer);

    L.marker(destLatLng, { icon: createPinIcon('B', 'dest'), zIndexOffset: 600 })
      .bindPopup(
        `<div class="busu-popup"><div class="busu-popup-title">Destino</div><div class="busu-popup-row">${escapeHtml(destination.label)}</div></div>`,
      )
      .addTo(this.routeLayer);

    // 6. Live buses relevant to this route option
    const lineColors = new Map<string, 'leg1' | 'leg2'>();
    lineColors.set(leg1.lineNumber, 'leg1');
    if (leg2) lineColors.set(leg2.lineNumber, 'leg2');

    const routeLineSet = new Set(lineColors.keys());
    const relevantVehicles = (params.rawVehicles ?? params.snappedBuses.map((sb) => sb.bus)).filter(
      (v) => routeLineSet.has(v.lineNumber),
    );
    const relevantSnapped = params.snappedBuses.filter((sb) => routeLineSet.has(sb.lineNumber));

    this.updateLiveBuses({
      graph,
      vehicles: relevantVehicles,
      snappedBuses: relevantSnapped,
      lineColors,
    });

    // Update legend
    this.legendEl.innerHTML = `
      <span class="legend-item"><i class="legend-swatch leg1"></i><span class="mono">${escapeHtml(leg1.lineNumber)}</span></span>
      ${leg2 ? `<span class="legend-item"><i class="legend-swatch leg2"></i><span class="mono">${escapeHtml(leg2.lineNumber)}</span></span>` : ''}
      ${option.transfer ? `<span class="legend-item">${renderIcon('transfer', 12)}<span>Baldeação</span></span>` : ''}
      ${hasVisibleFavoriteStop ? `<span class="legend-item"><i class="legend-dot fav"></i><span>Favorita</span></span>` : ''}
      <span class="legend-item"><i class="legend-swatch walk"></i>A pé</span>
    `;

    this.lastBounds = computeBounds(allCoords);
    if (params.fitView !== false && this.lastBounds) {
      this.fitBoundsAfterLayout(16, 34);
    } else {
      this.refreshStopDotRadii();
    }
  }

  private drawLeg(
    graph: TransitGraphIndex,
    pattern: TransitPattern | undefined,
    leg: RouteOption['legs'][number],
    color: string,
    label: string,
    favoriteStopIds: ReadonlySet<number>,
  ): { coords: LatLngTuple[]; hasFavorite: boolean } {
    let coords: LatLngTuple[] = [];
    if (pattern) {
      const startStop = pattern.stops[leg.boardStopIndex];
      const endStop = pattern.stops[leg.alightStopIndex];
      if (startStop && endStop) {
        coords = slicePatternShape(pattern, startStop.distMeters, endStop.distMeters, graph.stopById);
      }
    }
    if (coords.length < 2) {
      coords = [
        [leg.boardStop.lat, leg.boardStop.lon],
        [leg.alightStop.lat, leg.alightStop.lon],
      ];
    }

    // Contrast halo underneath the route line
    L.polyline(coords, {
      color: HALO_COLOR,
      weight: 7.5,
      opacity: 0.8,
      lineCap: 'round',
      lineJoin: 'round',
      renderer: this.canvasRenderer,
    }).addTo(this.routeLayer);

    L.polyline(coords, {
      color,
      weight: 4.5,
      opacity: 0.96,
      lineCap: 'round',
      lineJoin: 'round',
      renderer: this.canvasRenderer,
    })
      .bindPopup(
        `
        <div class="busu-popup">
          <div class="busu-popup-title">${escapeHtml(label)} · Linha ${escapeHtml(leg.lineNumber)}</div>
          <div class="busu-popup-row">${formatMinutesAsTime(leg.boardMin)} → ${formatMinutesAsTime(leg.alightMin)} (${leg.rideMin} min)</div>
          <div class="busu-popup-meta">${leg.stopsCount} paradas · ${formatDistanceLabel(leg.distanceMeters)}</div>
        </div>
        `,
      )
      .addTo(this.routeLayer);

    let hasFavorite = false;
    const priorityMarkers: L.CircleMarker[] = [];

    // Draw intermediate stops on Canvas with zoom-adaptive radii
    if (pattern) {
      const lo = Math.min(leg.boardStopIndex, leg.alightStopIndex);
      const hi = Math.max(leg.boardStopIndex, leg.alightStopIndex);
      for (let idx = lo; idx <= hi; idx += 1) {
        const ps = pattern.stops[idx];
        if (!ps) continue;
        const stop = graph.stopById.get(ps.stopId);
        if (!stop) continue;

        const isEndpoint = idx === leg.boardStopIndex || idx === leg.alightStopIndex;
        const isFav = favoriteStopIds.has(stop.id);
        if (isFav) hasFavorite = true;

        const role: StopMarkerRole = isFav ? 'favorite' : isEndpoint ? 'endpoint' : 'intermediate';
        const favBadge = isFav
          ? `<div class="busu-popup-fav">${renderIcon('starFilled', 12)}<span>Parada favorita</span></div>`
          : '';

        const marker = this.addStopMarker({
          stop,
          color,
          role,
          popupHtml: `
            <div class="busu-popup">
              <div class="busu-popup-title">${isEndpoint ? (idx === leg.boardStopIndex ? 'Embarque' : 'Desembarque') : 'Parada'} · #${stop.id}</div>
              ${favBadge}
              <div class="busu-popup-row">${escapeHtml(stop.name)}</div>
              <div class="busu-popup-meta">Linha ${escapeHtml(leg.lineNumber)} · ${isEndpoint ? (idx === leg.boardStopIndex ? `Previsto ${formatMinutesAsTime(leg.boardMin)}` : `Chegada ${formatMinutesAsTime(leg.alightMin)}`) : `+${ps.offsetMin} min do terminal`}</div>
            </div>
          `,
        });

        if (isFav || isEndpoint) {
          priorityMarkers.push(marker);
        }
      }
    }

    for (const m of priorityMarkers) {
      m.bringToFront();
    }

    return { coords, hasFavorite };
  }

  public renderLine(params: LiveMapLineParams): void {
    if (this.destroyed) return;
    this.routeLayer.clearLayers();
    this.trackedStopDots = [];

    const { graph, pattern, vehicles } = params;
    const favoriteStopIds = params.favoriteStopIds ?? new Set<number>();
    const coords = patternShapeToLatLngs(pattern);

    if (coords.length >= 2) {
      L.polyline(coords, {
        color: HALO_COLOR,
        weight: 7,
        opacity: 0.78,
        lineCap: 'round',
        lineJoin: 'round',
        renderer: this.canvasRenderer,
      }).addTo(this.routeLayer);

      L.polyline(coords, {
        color: LEG1_COLOR,
        weight: 4.2,
        opacity: 0.94,
        lineCap: 'round',
        lineJoin: 'round',
        renderer: this.canvasRenderer,
      }).addTo(this.routeLayer);
    }

    const stopCoords: LatLngTuple[] = [];
    const priorityMarkers: L.CircleMarker[] = [];
    let hasVisibleFavoriteStop = false;

    for (let i = 0; i < pattern.stops.length; i += 1) {
      const ps = pattern.stops[i]!;
      const stop = graph.stopById.get(ps.stopId);
      if (!stop) continue;
      stopCoords.push([stop.lat, stop.lon]);

      const isTerminalOrEdge = Boolean(stop.isTerminal) || i === 0 || i === pattern.stops.length - 1;
      const isFav = favoriteStopIds.has(stop.id);
      if (isFav) hasVisibleFavoriteStop = true;

      const role: StopMarkerRole = isFav ? 'favorite' : isTerminalOrEdge ? 'terminal' : 'intermediate';
      const favBadge = isFav
        ? `<div class="busu-popup-fav">${renderIcon('starFilled', 12)}<span>Parada favorita</span></div>`
        : '';

      const marker = this.addStopMarker({
        stop,
        color: LEG1_COLOR,
        role,
        popupHtml: `
          <div class="busu-popup">
            <div class="busu-popup-title">${stop.isTerminal ? `${renderIcon('building', 14)}<span>Terminal</span>` : '<span>Parada</span>'} #${stop.id}</div>
            ${favBadge}
            <div class="busu-popup-row">${escapeHtml(stop.name)}</div>
            <div class="busu-popup-meta">+${ps.offsetMin} min · ${formatDistanceLabel(ps.distMeters)} do início</div>
          </div>
        `,
      });

      if (isFav || isTerminalOrEdge) {
        priorityMarkers.push(marker);
      }
    }

    for (const m of priorityMarkers) {
      m.bringToFront();
    }

    const snapped = snapLiveBusesToGraph(graph, vehicles);
    this.updateLiveBuses({
      graph,
      vehicles,
      snappedBuses: snapped,
      directionFallback: pattern.direction,
    });

    this.legendEl.innerHTML = `
      <span class="legend-item"><i class="legend-swatch leg1"></i>Linha <span class="mono">${escapeHtml(pattern.lineNumber)}</span> (${escapeHtml(pattern.direction)})</span>
      ${hasVisibleFavoriteStop ? `<span class="legend-item"><i class="legend-dot fav"></i><span>Favorita</span></span>` : ''}
      <span class="legend-item">${renderIcon('bus', 12)}<span>${vehicles.length} ao vivo</span></span>
    `;

    // Prefer focusing on the Plano Piloto stop corridor if available, else the full shape
    const boundsSource = stopCoords.length >= 2 ? stopCoords : coords;
    this.lastBounds = computeBounds(boundsSource);
    if (params.fitView !== false && this.lastBounds) {
      this.fitBoundsAfterLayout(15, 30);
    } else {
      this.refreshStopDotRadii();
    }
  }

  /**
   * Smoothly updates live bus markers in-place (reusing existing Leaflet markers to avoid flicker/jank).
   */
  public updateLiveBuses(params: {
    graph: TransitGraphIndex;
    vehicles: readonly NormalizedLiveBus[];
    snappedBuses?: readonly SnappedLiveBus[];
    lineColors?: ReadonlyMap<string, 'leg1' | 'leg2'>;
    directionFallback?: string | null;
  }): void {
    if (this.destroyed) return;

    const snappedByKey = new Map<string, SnappedLiveBus>();
    for (const sb of params.snappedBuses ?? []) {
      snappedByKey.set(`${sb.bus.lineNumber}:${sb.bus.vehiclePrefix}`, sb);
    }

    const seenKeys = new Set<string>();

    for (const bus of params.vehicles) {
      const key = `${bus.lineNumber}:${bus.vehiclePrefix}`;
      seenKeys.add(key);

      const snapped = snappedByKey.get(key) ?? null;
      const pattern = snapped ? params.graph.patternById.get(snapped.patternId) : null;
      const heading = resolveBusHeadingDeg(bus, pattern, snapped?.arcMeters);
      const nextStopName =
        snapped?.nextStopId != null
          ? params.graph.stopById.get(snapped.nextStopId)?.name ?? null
          : null;
      const variant = params.lineColors?.get(bus.lineNumber) ?? 'leg1';
      const popupHtml = buildBusPopupHtml(bus, snapped, nextStopName, params.directionFallback);
      const icon = createBusIcon(bus.lineNumber, heading, variant);

      const existing = this.busMarkers.get(key);
      if (existing) {
        existing.setLatLng([bus.lat, bus.lon]);
        existing.setIcon(icon);
        const popup = existing.getPopup();
        if (popup) {
          popup.setContent(popupHtml);
        } else {
          existing.bindPopup(popupHtml);
        }
      } else {
        const marker = L.marker([bus.lat, bus.lon], {
          icon,
          zIndexOffset: 700,
        }).bindPopup(popupHtml);
        marker.addTo(this.busLayer);
        this.busMarkers.set(key, marker);
      }
    }

    for (const [key, marker] of this.busMarkers.entries()) {
      if (!seenKeys.has(key)) {
        this.busLayer.removeLayer(marker);
        this.busMarkers.delete(key);
      }
    }
  }

  public destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    if (typeof document !== 'undefined') {
      document.removeEventListener('pointerdown', this.handleOutsidePointerDown, true);
    }
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.trackedStopDots = [];
    this.busMarkers.clear();
    this.map.remove();
  }
}
