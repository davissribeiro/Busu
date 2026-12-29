import { APP_IDENTITY, REFERENCE_LINES, REFERENCE_TRIPS } from '../config/semob.ts';
import {
  resolveMapPoint,
  searchPlaces,
  searchPlacesOffline,
  type GeocodedPlace,
} from '../core/geocoder.ts';
import {
  formatSignalAgeLabel,
  SemobGpsClient,
  type LiveGpsSnapshot,
} from '../core/gps-client.ts';
import { searchOfflineIndex } from '../core/offline-search.ts';
import {
  planRouteWithRealtime,
  type RealtimeRouteComparison,
} from '../core/realtime-router.ts';
import {
  formatMinutesAsTime,
  planRoute,
  type RouteOption,
  type RoutePoint,
  type TransitGraphIndex,
} from '../core/router.ts';
import {
  formatDayTypeLabel,
  formatDistanceLabel,
  formatFareBrl,
  getBrasiliaNow,
  getNextDeparture,
} from '../core/schedule-utils.ts';
import { parseTimeToMinutes } from '../core/semob-normalize.ts';
import { UserStore, type BackupImportMode } from '../core/user-store.ts';
import type { ServiceDayType, TransitLine, TransitPattern } from '../types/transit.ts';
import type { SavedPlace, ThemePreference, UserStoreData } from '../types/user.ts';
import { escapeHtml, formatShortDateTimeBrt } from './dom.ts';
import { openMapPointPicker } from './map-picker.ts';

export type ActiveTab = 'home' | 'routes' | 'lines' | 'settings';

export interface BusuAppOptions {
  root: HTMLElement;
  graph: TransitGraphIndex;
  userStore?: UserStore;
  gpsClient?: SemobGpsClient;
  loadedFromCache?: boolean;
}

export class BusuApp {
  private readonly root: HTMLElement;
  private readonly graph: TransitGraphIndex;
  private readonly store: UserStore;
  private readonly gps: SemobGpsClient;
  private readonly loadedFromCache: boolean;

  private activeTab: ActiveTab = 'home';
  private userState: UserStoreData;

  // Global GPS status shown in header
  private headerGps: LiveGpsSnapshot | null = null;
  private isNavigatorOnline =
    typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean'
      ? navigator.onLine
      : true;

  // Routes tab state
  private originQuery = '';
  private destQuery = '';
  private selectedOrigin: RoutePoint | null = null;
  private selectedDest: RoutePoint | null = null;
  private activeAutocompleteField: 'origin' | 'dest' | null = null;
  private autocompleteResults: GeocodedPlace[] = [];
  private autocompleteTimer: number | null = null;
  private routeDayType: ServiceDayType;
  private routeUseNow = true;
  private routeCustomTime = '08:00';
  private routeComparison: RealtimeRouteComparison | null = null;
  private routeLoadingGps = false;
  private showAllAlternatives = false;

  // Lines tab & detail state
  private lineSearchQuery = '';
  private selectedLineNumber: string | null = null;
  private selectedPatternId: string | null = null;
  private lineDayTab: ServiceDayType;
  private lineLiveSnapshot: LiveGpsSnapshot | null = null;
  private lineGpsLoading = false;

  // Settings / backup feedback
  private backupPasteText = '';
  private backupImportMode: BackupImportMode = 'merge';
  private backupFeedback: { kind: 'ok' | 'error'; text: string } | null = null;
  private toastText: string | null = null;

  private clockInterval: number | null = null;
  private unsubStore: (() => void) | null = null;

  constructor(options: BusuAppOptions) {
    this.root = options.root;
    this.graph = options.graph;
    this.store = options.userStore ?? new UserStore();
    this.gps = options.gpsClient ?? new SemobGpsClient();
    this.loadedFromCache = options.loadedFromCache ?? false;
    this.userState = this.store.getState();

    const nowBrt = getBrasiliaNow();
    this.routeDayType = nowBrt.dayType;
    this.routeCustomTime = nowBrt.timeLabel;
    this.lineDayTab = nowBrt.dayType;

    this.applyTheme(this.userState.preferences.theme);

    this.unsubStore = this.store.subscribe((next) => {
      this.userState = next;
      this.applyTheme(next.preferences.theme);
      this.render();
    });

    if (typeof window !== 'undefined') {
      window.addEventListener('online', () => {
        this.isNavigatorOnline = true;
        this.render();
      });
      window.addEventListener('offline', () => {
        this.isNavigatorOnline = false;
        this.render();
      });
      this.clockInterval = window.setInterval(() => {
        if (this.activeTab === 'home' || (this.activeTab === 'lines' && this.selectedLineNumber)) {
          this.render();
        }
      }, 30_000);
    }

    this.attachEvents();
    this.render();
  }

  public destroy(): void {
    this.unsubStore?.();
    if (this.clockInterval !== null && typeof window !== 'undefined') {
      window.clearInterval(this.clockInterval);
    }
  }

  private applyTheme(theme: ThemePreference): void {
    if (typeof document === 'undefined') return;
    if (theme === 'system') {
      document.documentElement.removeAttribute('data-theme');
    } else {
      document.documentElement.setAttribute('data-theme', theme);
    }
  }

  private cycleTheme(): void {
    const order: ThemePreference[] = ['system', 'light', 'dark'];
    const current = this.userState.preferences.theme;
    const next = order[(order.indexOf(current) + 1) % order.length]!;
    this.store.updatePreferences({ theme: next });
  }

  private showToast(message: string): void {
    this.toastText = message;
    this.render();
    if (typeof window !== 'undefined') {
      window.setTimeout(() => {
        if (this.toastText === message) {
          this.toastText = null;
          this.render();
        }
      }, 3200);
    }
  }

  private getEffectiveDepartureMin(): number {
    if (this.routeUseNow) {
      return getBrasiliaNow().minutesSinceMidnight;
    }
    return parseTimeToMinutes(this.routeCustomTime) ?? getBrasiliaNow().minutesSinceMidnight;
  }

  private async runRouteCalculation(forceGpsRefresh = false): Promise<void> {
    if (!this.selectedOrigin || !this.selectedDest) return;

    const depMin = this.getEffectiveDepartureMin();
    const query = {
      origin: this.selectedOrigin,
      destination: this.selectedDest,
      departureMin: depMin,
      dayType: this.routeDayType,
      maxWalkMeters: this.userState.preferences.maxWalkMeters,
      minTransferGainMin: this.userState.preferences.minTransferGainMin,
    };

    // 1. Show instant offline scheduled routes immediately (sub-15ms)
    const offlineBaseline = planRoute(this.graph, query);
    this.routeComparison = {
      ...offlineBaseline,
      baseline: offlineBaseline,
      gps: this.headerGps ?? {
        status: this.isNavigatorOnline ? 'scheduled_only' : 'offline',
        transport: 'none',
        badgeLabel: this.isNavigatorOnline
          ? 'Consultando GPS ao vivo…'
          : 'Offline · horário programado',
        fetchedAtMs: Date.now(),
        signalAgeSeconds: null,
        freshestAgeSeconds: null,
        vehicles: [],
        stats: {
          rawTotal: 0,
          droppedEmptyLine: 0,
          droppedStaleOrInvalidTime: 0,
          droppedBadCoords: 0,
          droppedByLineFilter: 0,
          kept: 0,
        },
        fromCache: false,
      },
      snappedBuses: [],
      realtimeAdjustedOptionIds: [],
      hasRealtimeAdjustments: false,
    };
    this.routeLoadingGps = true;
    this.showAllAlternatives = false;
    this.render();

    // 2. Enrich with live GPS if online (never blocks offline baseline)
    const liveResult = await planRouteWithRealtime(this.graph, query, this.gps, {
      forceRefresh: forceGpsRefresh,
    });
    this.headerGps = liveResult.gps;
    this.routeComparison = liveResult;
    this.routeLoadingGps = false;
    this.render();
  }

  private async openLineDetail(lineNumber: string): Promise<void> {
    const patterns = this.graph.bundle.patterns.filter((p) => p.lineNumber === lineNumber);
    if (patterns.length === 0) return;

    this.activeTab = 'lines';
    this.selectedLineNumber = lineNumber;
    this.selectedPatternId = patterns[0]!.id;
    this.lineDayTab = getBrasiliaNow().dayType;
    this.lineLiveSnapshot = null;
    this.lineGpsLoading = true;
    this.render();

    const snap = await this.gps.fetchLivePositions([lineNumber]);
    this.headerGps = snap;
    if (this.selectedLineNumber === lineNumber) {
      this.lineLiveSnapshot = snap;
      this.lineGpsLoading = false;
      this.render();
    }
  }

  private openQuickTrip(origin: RoutePoint, dest: RoutePoint, customMin?: number): void {
    this.activeTab = 'routes';
    this.selectedOrigin = origin;
    this.selectedDest = dest;
    this.originQuery = origin.label;
    this.destQuery = dest.label;
    this.activeAutocompleteField = null;
    if (customMin !== undefined) {
      this.routeUseNow = false;
      this.routeCustomTime = formatMinutesAsTime(customMin);
      this.routeDayType = 'weekday';
    }
    void this.runRouteCalculation();
  }

  private triggerAutocomplete(field: 'origin' | 'dest', query: string): void {
    this.activeAutocompleteField = field;
    const trimmed = query.trim();
    if (!trimmed) {
      this.autocompleteResults = [];
      this.renderAutocompleteMenu();
      return;
    }

    // Immediate offline suggestions
    this.autocompleteResults = searchPlacesOffline(this.graph, trimmed, {
      limit: 6,
      maxWalkMeters: this.userState.preferences.maxWalkMeters,
    });
    this.renderAutocompleteMenu();

    // Debounced online Photon/Nominatim enrichment
    if (this.autocompleteTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(this.autocompleteTimer);
    }
    if (this.isNavigatorOnline && trimmed.length >= 3 && typeof window !== 'undefined') {
      this.autocompleteTimer = window.setTimeout(async () => {
        const enriched = await searchPlaces(this.graph, trimmed, {
          limit: 6,
          allowOnline: true,
          maxWalkMeters: this.userState.preferences.maxWalkMeters,
        });
        const currentText = field === 'origin' ? this.originQuery : this.destQuery;
        if (this.activeAutocompleteField === field && currentText.trim() === trimmed) {
          this.autocompleteResults = enriched;
          this.renderAutocompleteMenu();
        }
      }, 280);
    }
  }

  private renderAutocompleteMenu(): void {
    const menus = this.root.querySelectorAll<HTMLElement>('[data-autocomplete-menu]');
    menus.forEach((menu) => {
      const field = menu.getAttribute('data-autocomplete-menu');
      if (field !== this.activeAutocompleteField || this.autocompleteResults.length === 0) {
        menu.innerHTML = '';
        menu.hidden = true;
        return;
      }

      menu.hidden = false;
      menu.innerHTML = this.autocompleteResults
        .map(
          (item, idx) => `
            <button type="button" class="suggestion-item" data-action="pick-suggestion" data-field="${field}" data-idx="${idx}">
              <span class="list-item-main">
                <span class="list-item-title">${escapeHtml(item.label)}</span>
                <span class="list-item-sub">${escapeHtml(item.subtitle)}${item.nearestStopMeters !== null ? ` · parada a ${item.nearestStopMeters} m` : ''}</span>
              </span>
              <span class="xs muted">${item.source === 'offline' ? 'Offline' : 'Mapa'}</span>
            </button>
          `,
        )
        .join('');
    });
  }

  private renderStatusPill(): string {
    if (!this.isNavigatorOnline) {
      return `<span class="status-pill offline" title="Sem rede; usando horários oficiais do pacote local"><span class="status-dot"></span>Offline</span>`;
    }
    if (this.headerGps) {
      if (this.headerGps.status === 'online') {
        const shortAge = formatSignalAgeLabel(this.headerGps.freshestAgeSeconds);
        return `<span class="status-pill online" title="${escapeHtml(this.headerGps.badgeLabel)}"><span class="status-dot"></span>GPS · ${escapeHtml(shortAge)}</span>`;
      }
      if (this.headerGps.status === 'offline') {
        return `<span class="status-pill offline" title="${escapeHtml(this.headerGps.detailMessage ?? this.headerGps.badgeLabel)}"><span class="status-dot"></span>Sem GPS · programado</span>`;
      }
      if (this.headerGps.status === 'stale') {
        return `<span class="status-pill stale" title="${escapeHtml(this.headerGps.detailMessage ?? this.headerGps.badgeLabel)}"><span class="status-dot"></span>Sinal antigo</span>`;
      }
      return `<span class="status-pill scheduled" title="${escapeHtml(this.headerGps.detailMessage ?? this.headerGps.badgeLabel)}"><span class="status-dot"></span>Horário programado</span>`;
    }
    const cacheTag = this.loadedFromCache ? 'Offline pronto' : 'Plano Piloto';
    return `<span class="status-pill scheduled"><span class="status-dot"></span>${cacheTag}</span>`;
  }

  private renderThemeButton(): string {
    const theme = this.userState.preferences.theme;
    const icon = theme === 'dark' ? '🌙' : theme === 'light' ? '☀️' : '◐';
    const label = theme === 'dark' ? 'Tema escuro' : theme === 'light' ? 'Tema claro' : 'Tema automático';
    return `<button type="button" class="icon-btn" data-action="cycle-theme" aria-label="${label}" title="${label}">${icon}</button>`;
  }

  // ===========================================================================
  // TAB 1: HOME
  // ===========================================================================
  private renderHomeTab(): string {
    const nowBrt = getBrasiliaNow();
    const homePlace = this.userState.savedPlaces.find((p) => p.kind === 'home');
    const workPlace = this.userState.savedPlaces.find((p) => p.kind === 'work');
    const otherPlaces = this.userState.savedPlaces.filter((p) => p.kind === 'favorite');

    const quickPlacesHtml = `
      <section class="card">
        <div class="card-title-row">
          <h2>Lugares rápidos</h2>
          <button type="button" class="btn btn-ghost" data-action="add-saved-place" data-kind="favorite">+ Salvar lugar</button>
        </div>
        <div class="quick-places-grid">
          <button type="button" class="quick-place-btn" data-action="${homePlace ? 'route-to-place' : 'add-saved-place'}" data-place-id="${homePlace?.id ?? ''}" data-kind="home">
            <span class="xs muted">🏠 Casa</span>
            <strong>${homePlace ? escapeHtml(homePlace.label) : 'Definir Casa'}</strong>
          </button>
          <button type="button" class="quick-place-btn" data-action="${workPlace ? 'route-to-place' : 'add-saved-place'}" data-place-id="${workPlace?.id ?? ''}" data-kind="work">
            <span class="xs muted">💼 Trabalho</span>
            <strong>${workPlace ? escapeHtml(workPlace.label) : 'Definir Trabalho'}</strong>
          </button>
          ${otherPlaces
            .slice(0, 4)
            .map(
              (p) => `
              <button type="button" class="quick-place-btn" data-action="route-to-place" data-place-id="${escapeHtml(p.id)}">
                <span class="xs muted">📍 Salvo</span>
                <strong>${escapeHtml(p.label)}</strong>
              </button>
            `,
            )
            .join('')}
        </div>
      </section>
    `;

    const tripsHtml =
      this.userState.frequentTrips.length > 0
        ? this.userState.frequentTrips
            .map(
              (t) => `
              <button type="button" class="list-item-btn" data-action="run-frequent-trip" data-trip-id="${escapeHtml(t.id)}">
                <span class="list-item-main">
                  <span class="list-item-title">${escapeHtml(t.label)}</span>
                  <span class="list-item-sub">${escapeHtml(t.origin.label)} → ${escapeHtml(t.destination.label)}</span>
                </span>
                <span class="small muted">→</span>
              </button>
            `,
            )
            .join('')
        : REFERENCE_TRIPS.map(
            (ref) => `
            <button type="button" class="list-item-btn" data-action="run-reference-trip" data-ref-id="${escapeHtml(ref.id)}">
              <span class="list-item-main">
                <span class="list-item-title">${escapeHtml(ref.label)}</span>
                <span class="list-item-sub">Trajeto típico do Plano Piloto · toque para comparar direto vs. integração</span>
              </span>
              <span class="small muted">→</span>
            </button>
          `,
          ).join('');

    const favLines = this.userState.favoriteLines;
    const favLinesHtml =
      favLines.length > 0
        ? `<div class="stack">${favLines
            .map((lineNum) => this.renderLineSummaryRow(lineNum, nowBrt.dayType, nowBrt.minutesSinceMidnight))
            .join('')}</div>`
        : `
          <p class="small muted" style="margin: 0 0 0.65rem;">
            Toque em uma linha-referência para consultar horários ou favorite suas linhas do dia a dia:
          </p>
          <div class="chips">
            ${REFERENCE_LINES.map(
              (ln) =>
                `<button type="button" class="chip-btn accent" data-action="open-line" data-line="${ln}">🚌 ${ln}</button>`,
            ).join('')}
          </div>
        `;

    return `
      <button type="button" class="hero-search-btn" data-action="go-tab" data-tab="routes">
        <span>
          <strong>Para onde vamos?</strong>
          <span class="small muted">Compare ônibus direto vs. 1 integração no Plano Piloto</span>
        </span>
        <span style="font-size: 1.35rem;">🔎</span>
      </button>

      ${quickPlacesHtml}

      <section class="card">
        <div class="card-title-row">
          <h2>${this.userState.frequentTrips.length > 0 ? 'Trajetos frequentes' : 'Trajetos rápidos'}</h2>
          <span class="xs muted">${nowBrt.dayLabel} · ${nowBrt.timeLabel}</span>
        </div>
        <div class="stack">${tripsHtml}</div>
      </section>

      <section class="card">
        <div class="card-title-row">
          <h2>Linhas favoritas</h2>
          <button type="button" class="btn btn-ghost" data-action="go-tab" data-tab="lines">Ver todas (${this.graph.bundle.stats.totalLines})</button>
        </div>
        ${favLinesHtml}
      </section>
    `;
  }

  private renderLineSummaryRow(
    lineNumber: string,
    dayType: ServiceDayType,
    nowMin: number,
  ): string {
    const line = this.graph.lineByNumber.get(lineNumber);
    const pat = this.graph.bundle.patterns.find((p) => p.lineNumber === lineNumber);
    const next = pat ? getNextDeparture(pat, dayType, nowMin) : null;
    const nextText = next
      ? `Próxima ${next.timeLabel} (${next.countdownLabel})`
      : 'Sem partida programada hoje';

    return `
      <button type="button" class="list-item-btn" data-action="open-line" data-line="${escapeHtml(lineNumber)}">
        <span class="line-badge">${escapeHtml(lineNumber)}</span>
        <span class="list-item-main">
          <span class="list-item-title">${escapeHtml(line?.name ?? `Linha ${lineNumber}`)}</span>
          <span class="list-item-sub">${escapeHtml(nextText)} · ${formatFareBrl(line?.fareBrl ?? 0)}</span>
        </span>
        <span class="small muted">›</span>
      </button>
    `;
  }

  // ===========================================================================
  // TAB 2: ROUTES (Comparative Direct vs. 1 Transfer)
  // ===========================================================================
  private renderRoutesTab(): string {
    const canSearch = Boolean(this.selectedOrigin && this.selectedDest);

    const formHtml = `
      <section class="card">
        <div class="stack">
          <div class="field-group">
            <label class="field-label" for="busu-origin-input">Origem</label>
            <div class="input-row">
              <input
                id="busu-origin-input"
                class="text-input"
                type="text"
                autocomplete="off"
                placeholder="Ex.: SQN 411, Rodoviária, Clube da Aeronáutica…"
                value="${escapeHtml(this.originQuery)}"
                data-input="origin"
              />
              <button type="button" class="icon-btn" data-action="use-my-location" data-field="origin" title="Usar minha localização" aria-label="Usar minha localização">📍</button>
              <button type="button" class="icon-btn" data-action="pick-on-map" data-field="origin" title="Escolher origem no mapa" aria-label="Escolher origem no mapa">🗺️</button>
            </div>
            <div class="suggestions-menu" data-autocomplete-menu="origin" hidden></div>
          </div>

          <div class="field-group">
            <div style="display:flex;align-items:center;justify-content:space-between;">
              <label class="field-label" for="busu-dest-input">Destino</label>
              <button type="button" class="btn btn-ghost" data-action="swap-endpoints" style="min-height:28px;padding:0.15rem 0.5rem;">⇅ Inverter</button>
            </div>
            <div class="input-row">
              <input
                id="busu-dest-input"
                class="text-input"
                type="text"
                autocomplete="off"
                placeholder="Ex.: Ministério das Comunicações, APCEF, Santa Lúcia Sul…"
                value="${escapeHtml(this.destQuery)}"
                data-input="dest"
              />
              <button type="button" class="icon-btn" data-action="pick-on-map" data-field="dest" title="Escolher destino no mapa" aria-label="Escolher destino no mapa">🗺️</button>
            </div>
            <div class="suggestions-menu" data-autocomplete-menu="dest" hidden></div>
          </div>
        </div>

        <div class="route-controls-row">
          <div class="segmented" role="group" aria-label="Tipo de dia">
            ${(['weekday', 'saturday', 'sunday'] as const)
              .map(
                (dt) =>
                  `<button type="button" class="${this.routeDayType === dt ? 'active' : ''}" data-action="set-route-day" data-day="${dt}">${formatDayTypeLabel(dt)}</button>`,
              )
              .join('')}
          </div>

          <button type="button" class="btn btn-ghost ${this.routeUseNow ? 'chip-btn accent' : ''}" data-action="toggle-route-now">
            ${this.routeUseNow ? '⏱ Agora' : '🕒 Hora fixa'}
          </button>

          ${
            !this.routeUseNow
              ? `<input type="time" class="text-input" style="width:110px;min-height:36px;padding:0.25rem 0.5rem;" value="${escapeHtml(this.routeCustomTime)}" data-input="route-time" aria-label="Horário de saída" />`
              : ''
          }
        </div>

        <div class="route-controls-row" style="margin-top:0.75rem;">
          <button type="button" class="btn btn-primary" style="flex:1;" data-action="calculate-route" ${canSearch ? '' : 'disabled'}>
            Buscar rotas
          </button>
          ${
            canSearch
              ? `<button type="button" class="btn btn-secondary" data-action="save-current-trip" title="Salvar como trajeto frequente">☆ Salvar</button>`
              : ''
          }
        </div>
      </section>
    `;

    if (!this.routeComparison) {
      return `
        ${formHtml}
        <section class="card">
          <h3>Sugestões rápidas no Plano Piloto</h3>
          <p class="small muted" style="margin:0.25rem 0 0.7rem;">
            Toque em um trajeto pronto ou escolha origem e destino acima (por texto ou no mapa):
          </p>
          <div class="stack">
            ${REFERENCE_TRIPS.map(
              (ref) => `
              <button type="button" class="list-item-btn" data-action="run-reference-trip" data-ref-id="${escapeHtml(ref.id)}">
                <span class="list-item-main">
                  <span class="list-item-title">${escapeHtml(ref.label)}</span>
                  <span class="list-item-sub">Comparar direto vs. 1 baldeação</span>
                </span>
                <span class="small muted">→</span>
              </button>
            `,
            ).join('')}
          </div>
        </section>
      `;
    }

    const cmp = this.routeComparison;
    const bannerClass =
      cmp.recommendation === 'transfer_faster' || cmp.recommendation === 'transfer_only'
        ? 'transfer'
        : cmp.recommendation === 'direct'
          ? 'direct'
          : 'none';

    const savingsBadge =
      cmp.timeSavedWithTransferMin !== null && cmp.timeSavedWithTransferMin > 0
        ? `<span class="savings-pill">Integração ganha ${cmp.timeSavedWithTransferMin} min</span>`
        : '';

    const gpsNote = this.routeLoadingGps
      ? `<span class="xs muted">Atualizando GPS ao vivo…</span>`
      : `<span class="xs muted">${escapeHtml(cmp.gps.badgeLabel)} · saída ${formatMinutesAsTime(cmp.query.departureMin)} (${formatDayTypeLabel(cmp.query.dayType)})</span>`;

    const compareCards = `
      <div class="compare-grid">
        ${
          cmp.bestDirect
            ? this.renderRouteOptionCard(
                cmp.bestDirect,
                'Melhor ônibus direto',
                cmp.recommendation === 'direct',
              )
            : `<article class="route-card"><div class="route-card-head"><strong>Ônibus direto</strong></div><p class="small muted" style="margin:0;">Nenhuma linha direta disponível neste horário.</p></article>`
        }
        ${
          cmp.bestTransfer
            ? this.renderRouteOptionCard(
                cmp.bestTransfer,
                'Melhor com 1 integração',
                cmp.recommendation === 'transfer_faster' || cmp.recommendation === 'transfer_only',
                cmp.timeSavedWithTransferMin,
              )
            : `<article class="route-card"><div class="route-card-head"><strong>1 integração</strong></div><p class="small muted" style="margin:0;">Nenhuma combinação com 1 baldeação superou o trajeto direto.</p></article>`
        }
      </div>
    `;

    const extraDirect = cmp.directOptions.slice(1);
    const extraTransfer = cmp.transferOptions.slice(1);
    const extraCount = extraDirect.length + extraTransfer.length;

    const extrasHtml =
      extraCount > 0
        ? `
          <section class="card">
            <div class="card-title-row" style="margin-bottom:${this.showAllAlternatives ? '0.65rem' : '0'};">
              <h3>Outras opções (${extraCount})</h3>
              <button type="button" class="btn btn-ghost" data-action="toggle-more-routes">
                ${this.showAllAlternatives ? 'Ocultar' : 'Mostrar todas'}
              </button>
            </div>
            ${
              this.showAllAlternatives
                ? `<div class="stack">
                    ${extraDirect.map((o) => this.renderRouteOptionCard(o, 'Direto alternativo', false)).join('')}
                    ${extraTransfer.map((o) => this.renderRouteOptionCard(o, 'Integração alternativa', false)).join('')}
                  </div>`
                : ''
            }
          </section>
        `
        : '';

    return `
      ${formHtml}
      <section class="rec-banner ${bannerClass}">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:0.5rem;flex-wrap:wrap;">
          ${savingsBadge || `<strong>${cmp.recommendation === 'direct' ? 'Recomendado: Ônibus direto' : cmp.recommendation === 'none' ? 'Sem rotas neste horário' : 'Recomendado: 1 integração'}</strong>`}
          <button type="button" class="btn btn-ghost" data-action="refresh-route-gps" style="min-height:30px;padding:0.15rem 0.55rem;">↻ GPS</button>
        </div>
        <div class="small"><strong>${escapeHtml(cmp.recommendationReason)}</strong></div>
        ${gpsNote}
      </section>

      ${compareCards}
      ${extrasHtml}
    `;
  }

  private renderRouteOptionCard(
    opt: RouteOption,
    heading: string,
    isRecommended: boolean,
    savedMin?: number | null,
  ): string {
    const [leg1, leg2] = opt.legs;
    const isRealtime = opt.legs.some((l) => l.isRealtimeAdjusted);

    const savingsPill =
      opt.kind === 'transfer' && typeof savedMin === 'number' && savedMin > 0
        ? `<span class="savings-pill">-${savedMin} min</span>`
        : '';

    return `
      <article class="route-card ${isRecommended ? 'recommended' : ''}">
        <div class="route-card-head">
          <div>
            <div class="xs muted" style="font-weight:700;text-transform:uppercase;">${escapeHtml(heading)}</div>
            <div class="duration-big">${opt.totalDurationMin} min</div>
            <div class="xs muted">${formatMinutesAsTime(opt.departureMin)} → ${formatMinutesAsTime(opt.arrivalMin)} · ${formatFareBrl(opt.estimatedFareBrl)}</div>
          </div>
          <div style="display:flex;flex-direction:column;align-items:flex-end;gap:0.3rem;">
            ${isRecommended ? `<span class="xs" style="color:var(--ok);font-weight:800;">★ Recomendada</span>` : ''}
            ${savingsPill}
          </div>
        </div>

        <div class="route-metrics">
          <span class="metric-tag">🚶 ${opt.totalWalkMin} min (${formatDistanceLabel(opt.totalWalkMeters)})</span>
          <span class="metric-tag">⏳ Espera ${opt.totalWaitMin} min</span>
          <span class="metric-tag">🚌 Viagem ${opt.totalRideMin} min</span>
          ${isRealtime ? `<span class="metric-tag live">● GPS ao vivo</span>` : ''}
        </div>

        <div class="leg-block">
          <div style="display:flex;align-items:center;gap:0.45rem;flex-wrap:wrap;">
            <button type="button" class="line-badge" style="border:0;" data-action="open-line" data-line="${escapeHtml(leg1.lineNumber)}">${escapeHtml(leg1.lineNumber)}</button>
            <span class="small"><strong>${formatMinutesAsTime(leg1.boardMin)}</strong> → ${formatMinutesAsTime(leg1.alightMin)} (${leg1.rideMin} min)</span>
          </div>
          <div class="xs muted">Embarque: ${escapeHtml(leg1.boardStop.name)}</div>
          <div class="xs muted">Desembarque: ${escapeHtml(leg1.alightStop.name)} (${leg1.stopsCount} paradas)</div>
        </div>

        ${
          opt.transfer && leg2
            ? `
            <div class="transfer-callout">
              🔁 Baldeação em ${escapeHtml(opt.transfer.fromStop.name)}${opt.transfer.walkMeters > 0 ? ` → ${escapeHtml(opt.transfer.toStop.name)} (${opt.transfer.walkMeters} m)` : ''} · espera ${opt.transfer.waitMin} min
            </div>
            <div class="leg-block leg-2">
              <div style="display:flex;align-items:center;gap:0.45rem;flex-wrap:wrap;">
                <button type="button" class="line-badge secondary" style="border:0;" data-action="open-line" data-line="${escapeHtml(leg2.lineNumber)}">${escapeHtml(leg2.lineNumber)}</button>
                <span class="small"><strong>${formatMinutesAsTime(leg2.boardMin)}</strong> → ${formatMinutesAsTime(leg2.alightMin)} (${leg2.rideMin} min)</span>
              </div>
              <div class="xs muted">Embarque: ${escapeHtml(leg2.boardStop.name)}</div>
              <div class="xs muted">Desembarque: ${escapeHtml(leg2.alightStop.name)} (${leg2.stopsCount} paradas)</div>
            </div>
          `
            : ''
        }
      </article>
    `;
  }

  // ===========================================================================
  // TAB 3: LINES & LINE DETAIL (Countdown + Útil/Sáb/Dom + Stops)
  // ===========================================================================
  private renderLinesTab(): string {
    if (this.selectedLineNumber) {
      return this.renderLineDetail(this.selectedLineNumber);
    }

    const nowBrt = getBrasiliaNow();
    const trimmed = this.lineSearchQuery.trim();
    let matchedLines: TransitLine[];

    if (trimmed) {
      const hits = searchOfflineIndex(this.graph.bundle.searchIndex, trimmed, {
        kinds: ['line'],
        limit: 40,
      });
      matchedLines = hits
        .map((h) => (h.lineNumber ? this.graph.lineByNumber.get(h.lineNumber) : undefined))
        .filter((l): l is TransitLine => Boolean(l));
    } else {
      // Show favorites + reference lines first, then first 30 lines
      const priority = [...new Set([...this.userState.favoriteLines, ...REFERENCE_LINES])];
      const prioritySet = new Set(priority);
      const head = priority
        .map((n) => this.graph.lineByNumber.get(n))
        .filter((l): l is TransitLine => Boolean(l));
      const rest = this.graph.bundle.lines
        .filter((l) => !prioritySet.has(l.number))
        .slice(0, 30);
      matchedLines = [...head, ...rest];
    }

    return `
      <section class="card">
        <div class="field-group">
          <label class="field-label" for="busu-line-search">Buscar linha (${this.graph.bundle.stats.totalLines} no Plano Piloto)</label>
          <input
            id="busu-line-search"
            class="text-input"
            type="search"
            placeholder="Número ou corredor: 116.1, 0.032, L2 Norte, Esplanada…"
            value="${escapeHtml(this.lineSearchQuery)}"
            data-input="line-search"
          />
        </div>
        <div class="chips" style="margin-top:0.65rem;">
          ${REFERENCE_LINES.map(
            (ln) =>
              `<button type="button" class="chip-btn accent" data-action="open-line" data-line="${ln}">${ln}</button>`,
          ).join('')}
        </div>
      </section>

      <section class="card">
        <div class="card-title-row">
          <h2>${trimmed ? `Resultados (${matchedLines.length})` : 'Linhas em destaque'}</h2>
          <span class="xs muted">${nowBrt.dayLabel} · ${nowBrt.timeLabel}</span>
        </div>
        <div class="stack">
          ${
            matchedLines.length > 0
              ? matchedLines
                  .map((l) =>
                    this.renderLineSummaryRow(l.number, nowBrt.dayType, nowBrt.minutesSinceMidnight),
                  )
                  .join('')
              : `<p class="small muted" style="margin:0;">Nenhuma linha encontrada para "${escapeHtml(trimmed)}".</p>`
          }
        </div>
      </section>
    `;
  }

  private renderLineDetail(lineNumber: string): string {
    const line = this.graph.lineByNumber.get(lineNumber);
    const patterns = this.graph.bundle.patterns.filter((p) => p.lineNumber === lineNumber);
    const pattern: TransitPattern | undefined =
      patterns.find((p) => p.id === this.selectedPatternId) ?? patterns[0];

    if (!line || !pattern) {
      this.selectedLineNumber = null;
      return this.renderLinesTab();
    }

    const isFav = this.userState.favoriteLines.includes(lineNumber);
    const nowBrt = getBrasiliaNow();
    const nextToday = getNextDeparture(pattern, nowBrt.dayType, nowBrt.minutesSinceMidnight);
    const tabDepartures = pattern.departures[this.lineDayTab];
    const nextOnSelectedTab =
      this.lineDayTab === nowBrt.dayType ? nextToday?.departureMin ?? null : null;

    const liveBuses = this.lineLiveSnapshot?.vehicles ?? [];
    const liveInfoHtml = this.lineGpsLoading
      ? `<span class="xs muted">Consultando ônibus ao vivo…</span>`
      : liveBuses.length > 0
        ? `<span class="xs" style="color:var(--ok);font-weight:700;">● ${liveBuses.length} ônibus ao vivo agora (${formatSignalAgeLabel(this.lineLiveSnapshot?.freshestAgeSeconds ?? null)})</span>`
        : `<span class="xs muted">${escapeHtml(this.lineLiveSnapshot?.badgeLabel ?? 'Horário programado')}</span>`;

    return `
      <section class="card">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:0.5rem;margin-bottom:0.75rem;">
          <button type="button" class="btn btn-ghost" data-action="close-line-detail">← Linhas</button>
          <div style="display:flex;gap:0.4rem;">
            <button type="button" class="btn btn-ghost" data-action="refresh-line-gps">↻ GPS</button>
            <button
              type="button"
              class="icon-btn ${isFav ? 'fav-active' : ''}"
              data-action="toggle-fav-line"
              data-line="${escapeHtml(lineNumber)}"
              aria-label="${isFav ? 'Remover linha dos favoritos' : 'Favoritar linha'}"
            >${isFav ? '★' : '☆'}</button>
          </div>
        </div>

        <div style="display:flex;align-items:flex-start;gap:0.65rem;">
          <span class="line-badge" style="font-size:1.05rem;padding:0.35rem 0.65rem;">${escapeHtml(line.number)}</span>
          <div style="min-width:0;flex:1;">
            <h2 style="font-size:1rem;line-height:1.3;">${escapeHtml(line.name)}</h2>
            <div class="xs muted" style="margin-top:0.2rem;">
              ${formatFareBrl(line.fareBrl)} · ${pattern.durationMin} min percurso · ${formatDistanceLabel(pattern.lengthMeters)}
            </div>
            <div class="xs muted">${escapeHtml(line.operators.join(' / '))}</div>
          </div>
        </div>

        ${
          patterns.length > 1
            ? `
            <div class="segmented" style="margin-top:0.75rem;" role="group" aria-label="Sentido da linha">
              ${patterns
                .map(
                  (p) =>
                    `<button type="button" class="${p.id === pattern.id ? 'active' : ''}" data-action="select-pattern" data-pattern="${escapeHtml(p.id)}">${escapeHtml(p.direction)}</button>`,
                )
                .join('')}
            </div>
          `
            : ''
        }

        <div class="countdown-hero" style="margin-top:0.85rem;">
          <div>
            <div class="xs muted" style="font-weight:700;text-transform:uppercase;">Próxima partida (${nowBrt.dayLabel})</div>
            <div class="countdown-big">${nextToday ? escapeHtml(nextToday.countdownLabel) : 'Sem partidas hoje'}</div>
            <div style="margin-top:0.25rem;">${liveInfoHtml}</div>
          </div>
          ${
            nextToday
              ? `<div style="text-align:right;"><div class="xs muted">Terminal</div><strong style="font-size:1.25rem;">${nextToday.timeLabel}</strong></div>`
              : ''
          }
        </div>
      </section>

      <section class="card">
        <div class="card-title-row">
          <h3>Grade de horários</h3>
          <div class="segmented" role="tablist" aria-label="Horários por dia">
            ${(['weekday', 'saturday', 'sunday'] as const)
              .map(
                (dt) =>
                  `<button type="button" role="tab" aria-selected="${this.lineDayTab === dt}" class="${this.lineDayTab === dt ? 'active' : ''}" data-action="set-line-day" data-day="${dt}">${formatDayTypeLabel(dt)} (${pattern.departures[dt].length})</button>`,
              )
              .join('')}
          </div>
        </div>
        ${
          tabDepartures.length > 0
            ? `<div class="timetable-grid">
                ${tabDepartures
                  .map((min) => {
                    const isNext = nextOnSelectedTab !== null && min === nextOnSelectedTab && !nextToday?.isTomorrow;
                    const isPast =
                      this.lineDayTab === nowBrt.dayType && min < nowBrt.minutesSinceMidnight;
                    const cls = isNext ? 'next' : isPast ? 'past' : '';
                    return `<span class="time-cell ${cls}">${formatMinutesAsTime(min)}</span>`;
                  })
                  .join('')}
              </div>`
            : `<p class="small muted" style="margin:0.5rem 0 0;">Esta linha não possui partidas programadas para ${formatDayTypeLabel(this.lineDayTab)}.</p>`
        }
      </section>

      <section class="card">
        <div class="card-title-row">
          <h3>Paradas no Plano Piloto (${pattern.stops.length})</h3>
          <span class="xs muted">Tempo estimado desde o terminal</span>
        </div>
        <div class="stops-timeline">
          ${pattern.stops
            .map((ps) => {
              const stop = this.graph.stopById.get(ps.stopId);
              if (!stop) return '';
              const isStopFav = this.userState.favoriteStopIds.includes(stop.id);
              return `
                <div class="stop-row">
                  <span class="stop-offset">+${ps.offsetMin} min</span>
                  <div class="list-item-main">
                    <span class="list-item-title" style="font-size:0.86rem;">${escapeHtml(stop.name)}</span>
                    <span class="list-item-sub">Parada #${stop.id} · ${formatDistanceLabel(ps.distMeters)}</span>
                  </div>
                  <button
                    type="button"
                    class="icon-btn ${isStopFav ? 'fav-active' : ''}"
                    style="width:32px;height:32px;font-size:0.9rem;"
                    data-action="toggle-fav-stop"
                    data-stop-id="${stop.id}"
                    aria-label="${isStopFav ? 'Desfavoritar parada' : 'Favoritar parada'}"
                  >${isStopFav ? '★' : '☆'}</button>
                </div>
              `;
            })
            .join('')}
        </div>
      </section>
    `;
  }

  // ===========================================================================
  // TAB 4: SETTINGS, SAVED DATA & JSON BACKUP
  // ===========================================================================
  private renderSettingsTab(): string {
    const prefs = this.userState.preferences;
    const bundle = this.graph.bundle;

    return `
      <section class="card">
        <h2>Preferências de roteirização</h2>

        <div class="setting-row">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:0.75rem;">
            <label for="pref-min-gain"><strong>Ganho mínimo para sugerir baldeação</strong></label>
            <strong style="color:var(--accent);white-space:nowrap;flex-shrink:0;">${prefs.minTransferGainMin} min</strong>
          </div>
          <span class="xs muted">Só destaca 1 integração quando economizar pelo menos este tempo frente ao ônibus direto.</span>
          <input id="pref-min-gain" type="range" min="1" max="25" step="1" value="${prefs.minTransferGainMin}" data-pref="minTransferGainMin" />
        </div>

        <div class="setting-row">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:0.75rem;">
            <label for="pref-max-walk"><strong>Caminhada máxima até o ponto</strong></label>
            <strong style="color:var(--accent);white-space:nowrap;flex-shrink:0;">${prefs.maxWalkMeters} m</strong>
          </div>
          <input id="pref-max-walk" type="range" min="200" max="1200" step="50" value="${prefs.maxWalkMeters}" data-pref="maxWalkMeters" />
        </div>

        <div class="setting-row">
          <strong>Aparência (contraste claro/escuro)</strong>
          <div class="segmented" style="width:fit-content;" role="group" aria-label="Tema do aplicativo">
            ${(
              [
                ['system', 'Sistema'],
                ['light', 'Claro'],
                ['dark', 'Escuro'],
              ] as const
            )
              .map(
                ([val, lbl]) =>
                  `<button type="button" class="${prefs.theme === val ? 'active' : ''}" data-action="set-theme" data-theme="${val}">${lbl}</button>`,
              )
              .join('')}
          </div>
        </div>
      </section>

      <section class="card">
        <div class="card-title-row">
          <h2>Lugares salvos (${this.userState.savedPlaces.length})</h2>
          <button type="button" class="btn btn-ghost" data-action="add-saved-place" data-kind="favorite">+ Adicionar</button>
        </div>
        ${
          this.userState.savedPlaces.length > 0
            ? `<div class="stack">
                ${this.userState.savedPlaces
                  .map(
                    (p) => `
                    <div class="stop-row">
                      <div class="list-item-main">
                        <span class="list-item-title">${p.kind === 'home' ? '🏠 ' : p.kind === 'work' ? '💼 ' : '📍 '}${escapeHtml(p.label)}</span>
                        <span class="list-item-sub">${escapeHtml(p.address ?? `${p.lat.toFixed(4)}, ${p.lon.toFixed(4)}`)}</span>
                      </div>
                      <button type="button" class="btn btn-danger" style="min-height:34px;padding:0.25rem 0.6rem;font-size:0.78rem;" data-action="remove-place" data-place-id="${escapeHtml(p.id)}">Remover</button>
                    </div>
                  `,
                  )
                  .join('')}
              </div>`
            : `<p class="small muted" style="margin:0;">Nenhum lugar salvo ainda. Defina Casa, Trabalho ou seus pontos frequentes.</p>`
        }
      </section>

      <section class="card">
        <h2>Backup e restauração (JSON · schema v${APP_IDENTITY.userSchemaVersion})</h2>
        <p class="small muted" style="margin:0.25rem 0 0.75rem;">
          Seus lugares, trajetos frequentes, linhas/paradas favoritas e preferências ficam salvos localmente no aparelho. Exporte em JSON para migrar ou manter cópia de segurança.
        </p>

        <div class="route-controls-row" style="margin-top:0;">
          <button type="button" class="btn btn-primary" data-action="export-backup-download">⬇ Baixar JSON</button>
          <button type="button" class="btn btn-secondary" data-action="export-backup-copy">📋 Copiar JSON</button>
        </div>

        <div class="setting-row" style="margin-top:0.75rem;border-top:1px solid var(--border);">
          <strong>Importar backup JSON</strong>
          <div class="route-controls-row" style="margin-top:0.25rem;">
            <label class="btn btn-secondary" style="cursor:pointer;">
              📂 Escolher arquivo .json
              <input type="file" accept=".json,application/json" style="display:none;" data-input="backup-file" />
            </label>
            <div class="segmented" role="group" aria-label="Modo de importação">
              <button type="button" class="${this.backupImportMode === 'merge' ? 'active' : ''}" data-action="set-import-mode" data-mode="merge">Mesclar</button>
              <button type="button" class="${this.backupImportMode === 'replace' ? 'active' : ''}" data-action="set-import-mode" data-mode="replace">Substituir</button>
            </div>
          </div>

          <textarea
            class="backup-textarea"
            placeholder="Ou cole aqui o conteúdo JSON exportado pelo Busu…"
            data-input="backup-paste"
          >${escapeHtml(this.backupPasteText)}</textarea>

          <div>
            <button type="button" class="btn btn-secondary" data-action="import-backup-paste" ${this.backupPasteText.trim() ? '' : 'disabled'}>
              Importar texto colado
            </button>
          </div>

          ${
            this.backupFeedback
              ? `<div class="alert ${this.backupFeedback.kind}" role="status">${escapeHtml(this.backupFeedback.text)}</div>`
              : ''
          }
        </div>
      </section>

      <section class="card">
        <h3>Base offline do Plano Piloto</h3>
        <p class="small muted" style="margin:0.35rem 0 0;">
          Atualizada em ${escapeHtml(formatShortDateTimeBrt(bundle.generatedAtIso))} (BRT) ·
          ${bundle.stats.totalLines} linhas · ${bundle.stats.totalStops} paradas · ${bundle.stats.totalTransfers} integrações a pé.
        </p>
        <p class="xs muted" style="margin:0.35rem 0 0;">
          Dados abertos da SEMOB-DF. Projeto independente, sem vínculo oficial com o GDF.
        </p>
      </section>
    `;
  }

  private render(): void {
    // Preserve focused input cursor position when re-rendering
    const activeEl = document.activeElement as HTMLInputElement | HTMLTextAreaElement | null;
    const activeInputId = activeEl?.id || activeEl?.getAttribute('data-input') || null;
    const selStart = activeEl && 'selectionStart' in activeEl ? activeEl.selectionStart : null;

    let bodyHtml = '';
    if (this.activeTab === 'home') bodyHtml = this.renderHomeTab();
    else if (this.activeTab === 'routes') bodyHtml = this.renderRoutesTab();
    else if (this.activeTab === 'lines') bodyHtml = this.renderLinesTab();
    else bodyHtml = this.renderSettingsTab();

    this.root.innerHTML = `
      <div class="app-layout">
        <header class="topbar">
          <div class="brand-group">
            <div class="brand-row">
              <h1 class="brand">${APP_IDENTITY.appName}</h1>
              <span class="brand-sub">Plano Piloto</span>
            </div>
          </div>
          <div class="topbar-right">
            ${this.renderStatusPill()}
            ${this.renderThemeButton()}
          </div>
        </header>

        <main class="main-content">
          ${this.toastText ? `<div class="alert ok" role="status">${escapeHtml(this.toastText)}</div>` : ''}
          ${bodyHtml}
        </main>

        <nav class="bottom-nav" aria-label="Navegação principal">
          <div class="bottom-nav-inner">
            ${(
              [
                ['home', '🏠', 'Início'],
                ['routes', '🧭', 'Rotas'],
                ['lines', '🚌', 'Linhas'],
                ['settings', '⚙️', 'Ajustes'],
              ] as const
            )
              .map(
                ([tab, ico, label]) => `
                <button type="button" class="nav-btn ${this.activeTab === tab ? 'active' : ''}" data-action="go-tab" data-tab="${tab}" aria-current="${this.activeTab === tab ? 'page' : 'false'}">
                  <span class="nav-ico" aria-hidden="true">${ico}</span>
                  <span>${label}</span>
                </button>
              `,
              )
              .join('')}
          </div>
        </nav>
      </div>
    `;

    this.renderAutocompleteMenu();

    if (activeInputId) {
      const target =
        this.root.querySelector<HTMLInputElement | HTMLTextAreaElement>(`#${activeInputId}`) ??
        this.root.querySelector<HTMLInputElement | HTMLTextAreaElement>(
          `[data-input="${activeInputId}"]`,
        );
      if (target) {
        target.focus();
        if (selStart !== null && typeof target.setSelectionRange === 'function') {
          try {
            target.setSelectionRange(selStart, selStart);
          } catch {
            // Some input types (e.g. time/range) do not support selectionRange
          }
        }
      }
    }
  }

  private attachEvents(): void {
    this.root.addEventListener('click', (ev) => {
      const btn = (ev.target as Element | null)?.closest<HTMLElement>('[data-action]');
      if (!btn) {
        // Close open autocomplete menu when clicking outside
        if (this.activeAutocompleteField) {
          this.activeAutocompleteField = null;
          this.renderAutocompleteMenu();
        }
        return;
      }

      const action = btn.getAttribute('data-action');
      switch (action) {
        case 'go-tab': {
          const tab = btn.getAttribute('data-tab') as ActiveTab;
          this.activeTab = tab;
          if (tab !== 'lines') this.selectedLineNumber = null;
          this.render();
          break;
        }
        case 'cycle-theme': {
          this.cycleTheme();
          break;
        }
        case 'set-theme': {
          const t = btn.getAttribute('data-theme') as ThemePreference;
          this.store.updatePreferences({ theme: t });
          break;
        }
        case 'open-line': {
          const ln = btn.getAttribute('data-line');
          if (ln) void this.openLineDetail(ln);
          break;
        }
        case 'close-line-detail': {
          this.selectedLineNumber = null;
          this.render();
          break;
        }
        case 'select-pattern': {
          this.selectedPatternId = btn.getAttribute('data-pattern');
          this.render();
          break;
        }
        case 'set-line-day': {
          this.lineDayTab = btn.getAttribute('data-day') as ServiceDayType;
          this.render();
          break;
        }
        case 'refresh-line-gps': {
          if (this.selectedLineNumber) {
            const ln = this.selectedLineNumber;
            this.lineGpsLoading = true;
            this.render();
            void this.gps.fetchLivePositions([ln], { forceRefresh: true }).then((snap) => {
              this.headerGps = snap;
              if (this.selectedLineNumber === ln) {
                this.lineLiveSnapshot = snap;
                this.lineGpsLoading = false;
                this.render();
              }
            });
          }
          break;
        }
        case 'toggle-fav-line': {
          const ln = btn.getAttribute('data-line');
          if (ln) {
            const added = this.store.toggleFavoriteLine(ln);
            this.showToast(added ? `Linha ${ln} salva nos favoritos.` : `Linha ${ln} removida dos favoritos.`);
          }
          break;
        }
        case 'toggle-fav-stop': {
          const sid = Number(btn.getAttribute('data-stop-id'));
          if (Number.isInteger(sid) && sid > 0) {
            const added = this.store.toggleFavoriteStop(sid);
            this.showToast(added ? `Parada #${sid} favoritada.` : `Parada #${sid} removida.`);
          }
          break;
        }
        case 'pick-suggestion': {
          const field = btn.getAttribute('data-field') as 'origin' | 'dest';
          const idx = Number(btn.getAttribute('data-idx'));
          const picked = this.autocompleteResults[idx];
          if (picked) {
            if (field === 'origin') {
              this.selectedOrigin = picked;
              this.originQuery = picked.label;
            } else {
              this.selectedDest = picked;
              this.destQuery = picked.label;
            }
            this.activeAutocompleteField = null;
            this.autocompleteResults = [];
            this.render();
            if (this.selectedOrigin && this.selectedDest) {
              void this.runRouteCalculation();
            }
          }
          break;
        }
        case 'swap-endpoints': {
          const tmpPt = this.selectedOrigin;
          const tmpQ = this.originQuery;
          this.selectedOrigin = this.selectedDest;
          this.originQuery = this.destQuery;
          this.selectedDest = tmpPt;
          this.destQuery = tmpQ;
          this.render();
          if (this.selectedOrigin && this.selectedDest) {
            void this.runRouteCalculation();
          }
          break;
        }
        case 'pick-on-map': {
          const field = btn.getAttribute('data-field') as 'origin' | 'dest';
          openMapPointPicker({
            title: field === 'origin' ? 'Escolher origem no mapa' : 'Escolher destino no mapa',
            graph: this.graph,
            maxWalkMeters: this.userState.preferences.maxWalkMeters,
            initialPoint: field === 'origin' ? this.selectedOrigin : this.selectedDest,
            onSelect: (place) => {
              if (field === 'origin') {
                this.selectedOrigin = place;
                this.originQuery = place.label;
              } else {
                this.selectedDest = place;
                this.destQuery = place.label;
              }
              this.render();
              if (this.selectedOrigin && this.selectedDest) {
                void this.runRouteCalculation();
              }
            },
          });
          break;
        }
        case 'use-my-location': {
          if (typeof navigator === 'undefined' || !navigator.geolocation) {
            this.showToast('Geolocalização indisponível neste navegador.');
            return;
          }
          navigator.geolocation.getCurrentPosition(
            async (pos) => {
              const resolved = await resolveMapPoint(
                this.graph,
                pos.coords.latitude,
                pos.coords.longitude,
                { maxWalkMeters: this.userState.preferences.maxWalkMeters },
              );
              if (!resolved.withinPlanoPiloto) {
                this.showToast('Sua localização atual está fora do recorte do Plano Piloto.');
                return;
              }
              this.selectedOrigin = { ...resolved, label: `Minha posição (${resolved.label})` };
              this.originQuery = this.selectedOrigin.label;
              this.render();
              if (this.selectedDest) void this.runRouteCalculation();
            },
            () => {
              this.showToast('Não foi possível obter o GPS do aparelho. Escolha por texto ou no mapa.');
            },
            { enableHighAccuracy: true, timeout: 8000 },
          );
          break;
        }
        case 'set-route-day': {
          this.routeDayType = btn.getAttribute('data-day') as ServiceDayType;
          this.render();
          if (this.selectedOrigin && this.selectedDest) void this.runRouteCalculation();
          break;
        }
        case 'toggle-route-now': {
          this.routeUseNow = !this.routeUseNow;
          if (!this.routeUseNow) {
            this.routeCustomTime = getBrasiliaNow().timeLabel;
          }
          this.render();
          if (this.selectedOrigin && this.selectedDest) void this.runRouteCalculation();
          break;
        }
        case 'calculate-route': {
          void this.runRouteCalculation();
          break;
        }
        case 'refresh-route-gps': {
          void this.runRouteCalculation(true);
          break;
        }
        case 'toggle-more-routes': {
          this.showAllAlternatives = !this.showAllAlternatives;
          this.render();
          break;
        }
        case 'save-current-trip': {
          if (this.selectedOrigin && this.selectedDest) {
            this.store.saveFrequentTrip({
              origin: {
                label: this.selectedOrigin.label,
                lat: this.selectedOrigin.lat,
                lon: this.selectedOrigin.lon,
              },
              destination: {
                label: this.selectedDest.label,
                lat: this.selectedDest.lat,
                lon: this.selectedDest.lon,
              },
            });
            this.showToast('Trajeto salvo nos seus frequentes!');
          }
          break;
        }
        case 'run-frequent-trip': {
          const tripId = btn.getAttribute('data-trip-id');
          const trip = this.userState.frequentTrips.find((t) => t.id === tripId);
          if (trip) {
            this.openQuickTrip(trip.origin, trip.destination);
          }
          break;
        }
        case 'run-reference-trip': {
          const refId = btn.getAttribute('data-ref-id');
          const ref = REFERENCE_TRIPS.find((r) => r.id === refId);
          if (ref) {
            const origStop = this.graph.stopById.get(ref.originStopCodes[0]!);
            const destStop = this.graph.stopById.get(ref.destinationStopCodes[0]!);
            if (origStop && destStop) {
              this.openQuickTrip(
                {
                  label: ref.originName,
                  lat: origStop.lat,
                  lon: origStop.lon,
                  stopIds: ref.originStopCodes,
                },
                {
                  label: ref.destinationName,
                  lat: destStop.lat,
                  lon: destStop.lon,
                  stopIds: ref.destinationStopCodes,
                },
              );
            }
          }
          break;
        }
        case 'route-to-place': {
          const placeId = btn.getAttribute('data-place-id');
          const place = this.userState.savedPlaces.find((p) => p.id === placeId);
          if (place) {
            this.activeTab = 'routes';
            this.selectedDest = { label: place.label, lat: place.lat, lon: place.lon };
            this.destQuery = place.label;
            // Pre-fill Home as origin if heading to Work, or vice versa
            const counterpartKind = place.kind === 'work' ? 'home' : place.kind === 'home' ? 'work' : null;
            const counterpart = counterpartKind
              ? this.userState.savedPlaces.find((p) => p.kind === counterpartKind)
              : undefined;
            if (counterpart && !this.selectedOrigin) {
              this.selectedOrigin = {
                label: counterpart.label,
                lat: counterpart.lat,
                lon: counterpart.lon,
              };
              this.originQuery = counterpart.label;
            }
            this.render();
            if (this.selectedOrigin && this.selectedDest) void this.runRouteCalculation();
          }
          break;
        }
        case 'add-saved-place': {
          const kind = (btn.getAttribute('data-kind') as SavedPlace['kind']) || 'favorite';
          const title =
            kind === 'home'
              ? 'Definir Casa no mapa'
              : kind === 'work'
                ? 'Definir Trabalho no mapa'
                : 'Salvar lugar favorito';
          openMapPointPicker({
            title,
            graph: this.graph,
            maxWalkMeters: this.userState.preferences.maxWalkMeters,
            onSelect: (place) => {
              const label =
                kind === 'home'
                  ? `Casa · ${place.label}`
                  : kind === 'work'
                    ? `Trabalho · ${place.label}`
                    : place.label;
              this.store.savePlace({
                label,
                kind,
                lat: place.lat,
                lon: place.lon,
                address: place.subtitle,
              });
              this.showToast(`"${label}" salvo!`);
            },
          });
          break;
        }
        case 'remove-place': {
          const id = btn.getAttribute('data-place-id');
          if (id) {
            this.store.removePlace(id);
            this.showToast('Lugar removido.');
          }
          break;
        }
        case 'export-backup-download': {
          const json = this.store.exportBackupJson();
          const blob = new Blob([json], { type: 'application/json' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          const dayStamp = new Date().toISOString().slice(0, 10);
          a.href = url;
          a.download = `busu-backup-${dayStamp}.json`;
          document.body.appendChild(a);
          a.click();
          a.remove();
          URL.revokeObjectURL(url);
          this.backupFeedback = { kind: 'ok', text: `Backup exportado (${a.download}).` };
          this.render();
          break;
        }
        case 'export-backup-copy': {
          const json = this.store.exportBackupJson();
          if (navigator.clipboard?.writeText) {
            void navigator.clipboard.writeText(json).then(
              () => {
                this.backupFeedback = { kind: 'ok', text: 'JSON de backup copiado para a área de transferência.' };
                this.render();
              },
              () => {
                this.backupPasteText = json;
                this.backupFeedback = { kind: 'ok', text: 'Backup carregado no campo abaixo para cópia manual.' };
                this.render();
              },
            );
          } else {
            this.backupPasteText = json;
            this.backupFeedback = { kind: 'ok', text: 'Backup carregado no campo abaixo para cópia manual.' };
            this.render();
          }
          break;
        }
        case 'set-import-mode': {
          this.backupImportMode = (btn.getAttribute('data-mode') as BackupImportMode) || 'merge';
          this.render();
          break;
        }
        case 'import-backup-paste': {
          const res = this.store.importBackupJson(this.backupPasteText, this.backupImportMode);
          if (res.ok) {
            const migNote =
              res.migratedFromVersion !== null
                ? ` (migrado de v${res.migratedFromVersion} → v1)`
                : '';
            this.backupFeedback = {
              kind: 'ok',
              text: `Backup importado com sucesso${migNote}: ${res.data.savedPlaces.length} lugares, ${res.data.favoriteLines.length} linhas favoritas.`,
            };
            this.backupPasteText = '';
          } else {
            this.backupFeedback = { kind: 'error', text: res.error };
          }
          this.render();
          break;
        }
      }
    });

    this.root.addEventListener('input', (ev) => {
      const target = ev.target as HTMLInputElement | HTMLTextAreaElement | null;
      if (!target) return;

      const inputType = target.getAttribute('data-input');
      if (inputType === 'origin') {
        this.originQuery = target.value;
        this.selectedOrigin = null;
        this.triggerAutocomplete('origin', target.value);
      } else if (inputType === 'dest') {
        this.destQuery = target.value;
        this.selectedDest = null;
        this.triggerAutocomplete('dest', target.value);
      } else if (inputType === 'route-time') {
        this.routeCustomTime = target.value;
        if (this.selectedOrigin && this.selectedDest) void this.runRouteCalculation();
      } else if (inputType === 'line-search') {
        this.lineSearchQuery = target.value;
        this.render();
      } else if (inputType === 'backup-paste') {
        this.backupPasteText = target.value;
        const btn = this.root.querySelector<HTMLButtonElement>('[data-action="import-backup-paste"]');
        if (btn) btn.disabled = !this.backupPasteText.trim();
      }

      const pref = target.getAttribute('data-pref');
      if (pref === 'minTransferGainMin') {
        this.store.updatePreferences({ minTransferGainMin: Number(target.value) });
      } else if (pref === 'maxWalkMeters') {
        this.store.updatePreferences({ maxWalkMeters: Number(target.value) });
      }
    });

    this.root.addEventListener('change', (ev) => {
      const target = ev.target as HTMLInputElement | null;
      if (!target || target.getAttribute('data-input') !== 'backup-file') return;
      const file = target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        const text = typeof reader.result === 'string' ? reader.result : '';
        const res = this.store.importBackupJson(text, this.backupImportMode);
        this.backupFeedback = res.ok
          ? {
              kind: 'ok',
              text: `Arquivo "${file.name}" importado: ${res.data.savedPlaces.length} lugares, ${res.data.favoriteLines.length} linhas favoritas.`,
            }
          : { kind: 'error', text: res.error };
        this.render();
      };
      reader.readAsText(file);
    });
  }
}
