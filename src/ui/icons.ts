/**
 * Minimalist inline SVG icon library for Busu.
 * Zero external icon dependencies and zero emojis/emotes across UI and map popups.
 */

export type IconName =
  | 'brandMark'
  | 'home'
  | 'compass'
  | 'bus'
  | 'settings'
  | 'search'
  | 'sun'
  | 'moon'
  | 'themeAuto'
  | 'briefcase'
  | 'pin'
  | 'crosshair'
  | 'map'
  | 'swap'
  | 'clock'
  | 'timer'
  | 'walk'
  | 'transfer'
  | 'star'
  | 'starFilled'
  | 'refresh'
  | 'expand'
  | 'collapse'
  | 'recenter'
  | 'arrowLeft'
  | 'arrowRight'
  | 'chevronRight'
  | 'plus'
  | 'trash'
  | 'download'
  | 'copy'
  | 'upload'
  | 'close'
  | 'check'
  | 'radar'
  | 'gauge'
  | 'building'
  | 'navigation'
  | 'lock'
  | 'unlock'
  | 'layers'
  | 'alert';

interface IconDefinition {
  viewBox?: string;
  body: string;
  filled?: boolean;
}

const ICONS: Record<IconName, IconDefinition> = {
  brandMark: {
    viewBox: '0 0 28 28',
    filled: true,
    body: `
      <rect x="2" y="2" width="24" height="24" rx="7" fill="currentColor" opacity="0.14"/>
      <rect x="6.5" y="6.5" width="15" height="12.5" rx="3.2" fill="none" stroke="currentColor" stroke-width="2"/>
      <path d="M6.5 13h15" stroke="currentColor" stroke-width="1.8"/>
      <circle cx="10.2" cy="16.2" r="1.15" fill="currentColor"/>
      <circle cx="17.8" cy="16.2" r="1.15" fill="currentColor"/>
      <path d="M9.5 19.2v2M18.5 19.2v2" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
    `,
  },
  home: {
    body: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5.5 9.5V20a1 1 0 0 0 1 1h11a1 1 0 0 0 1-1V9.5"/><path d="M9.5 21v-6.5h5V21"/>',
  },
  compass: {
    body: '<circle cx="12" cy="12" r="9"/><polygon points="15.8 8.2 13.7 13.7 8.2 15.8 10.3 10.3 15.8 8.2"/>',
  },
  bus: {
    body: '<rect x="4" y="4" width="16" height="14" rx="3"/><path d="M4 11.5h16"/><path d="M8 18v2.5M16 18v2.5"/><circle cx="8.2" cy="14.8" r="1" fill="currentColor" stroke="none"/><circle cx="15.8" cy="14.8" r="1" fill="currentColor" stroke="none"/><path d="M9 4V2.5M15 4V2.5"/>',
  },
  settings: {
    body: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.08a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.08a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"/>',
  },
  search: {
    body: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.8-3.8"/>',
  },
  sun: {
    body: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2.5 12h2M19.5 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/>',
  },
  moon: {
    body: '<path d="M20.5 14.2A8.5 8.5 0 1 1 9.8 3.5a7 7 0 0 0 10.7 10.7Z"/>',
  },
  themeAuto: {
    body: '<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5v17"/><path d="M12 3.5a8.5 8.5 0 0 1 0 17" fill="currentColor" opacity="0.22" stroke="none"/>',
  },
  briefcase: {
    body: '<rect x="3" y="7" width="18" height="13" rx="2.5"/><path d="M8.5 7V5.5A1.5 1.5 0 0 1 10 4h4a1.5 1.5 0 0 1 1.5 1.5V7"/><path d="M3 12.5h18"/>',
  },
  pin: {
    body: '<path d="M12 21s6.5-5.6 6.5-11a6.5 6.5 0 1 0-13 0c0 5.4 6.5 11 6.5 11Z"/><circle cx="12" cy="10" r="2.4"/>',
  },
  crosshair: {
    body: '<circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none"/><path d="M12 2.5V5M12 19v2.5M2.5 12H5M19 12h2.5"/>',
  },
  map: {
    body: '<path d="M3 6.5 9 4l6 2.5 6-2.5v13.5L15 20l-6-2.5L3 20V6.5Z"/><path d="M9 4v13.5M15 6.5V20"/>',
  },
  swap: {
    body: '<path d="M7 4v16M7 4 4 7M7 4l3 3"/><path d="M17 20V4M17 20l-3-3M17 20l3-3"/>',
  },
  clock: {
    body: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 1.8"/>',
  },
  timer: {
    body: '<path d="M9.5 2.5h5M12 14l2.8-2.8"/><circle cx="12" cy="14" r="7.5"/>',
  },
  walk: {
    body: '<circle cx="13" cy="4.5" r="1.6" fill="currentColor" stroke="none"/><path d="M9.5 20.5 11.2 14l-1.5-2.5 2.3-3.2 2.6 2 2.4.8"/><path d="M11.2 14l3.3 2.5 1 4"/><path d="M9.7 11.5 7 13.5"/>',
  },
  transfer: {
    body: '<path d="M4 8.5h15.5M16 5l3.5 3.5L16 12"/><path d="M20 15.5H4.5M8 12l-3.5 3.5L8 19"/>',
  },
  star: {
    body: '<polygon points="12 3.2 14.7 8.7 20.8 9.6 16.4 13.9 17.4 20 12 17.1 6.6 20 7.6 13.9 3.2 9.6 9.3 8.7 12 3.2"/>',
  },
  starFilled: {
    filled: true,
    body: '<polygon points="12 3.2 14.7 8.7 20.8 9.6 16.4 13.9 17.4 20 12 17.1 6.6 20 7.6 13.9 3.2 9.6 9.3 8.7 12 3.2" fill="currentColor" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>',
  },
  refresh: {
    body: '<path d="M20 12a8 8 0 1 1-2.34-5.66L20 8.5"/><path d="M20 3.5v5h-5"/>',
  },
  expand: {
    body: '<path d="M14.5 4.5h5v5M9.5 19.5h-5v-5M19.5 4.5l-6 6M4.5 19.5l6-6"/>',
  },
  collapse: {
    body: '<path d="M19.5 9.5h-5v-5M4.5 14.5h5v5M14.5 9.5l5.5-5.5M9.5 14.5 4 20"/>',
  },
  recenter: {
    body: '<circle cx="12" cy="12" r="5.5"/><circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3"/>',
  },
  arrowLeft: {
    body: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
  },
  arrowRight: {
    body: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  },
  chevronRight: {
    body: '<path d="m9.5 6.5 5.5 5.5-5.5 5.5"/>',
  },
  plus: {
    body: '<path d="M12 5v14M5 12h14"/>',
  },
  trash: {
    body: '<path d="M4.5 6.5h15M9.5 6.5V4.8a1.3 1.3 0 0 1 1.3-1.3h2.4a1.3 1.3 0 0 1 1.3 1.3v1.7"/><path d="M6.5 6.5 7.4 19a1.8 1.8 0 0 0 1.8 1.5h5.6a1.8 1.8 0 0 0 1.8-1.5l.9-12.5"/>',
  },
  download: {
    body: '<path d="M12 4v11.5M7.5 11.5 12 16l4.5-4.5"/><path d="M4.5 19.5h15"/>',
  },
  copy: {
    body: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M6 15H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v1"/>',
  },
  upload: {
    body: '<path d="M12 16V4.5M7.5 9 12 4.5 16.5 9"/><path d="M4.5 19.5h15"/>',
  },
  close: {
    body: '<path d="M6 6l12 12M18 6 6 18"/>',
  },
  check: {
    body: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  },
  radar: {
    body: '<circle cx="12" cy="12" r="2" fill="currentColor" stroke="none"/><path d="M8.5 15.5a5 5 0 0 1 0-7M15.5 8.5a5 5 0 0 1 0 7"/><path d="M5.6 18.4a9 9 0 0 1 0-12.8M18.4 5.6a9 9 0 0 1 0 12.8"/>',
  },
  gauge: {
    body: '<path d="M4.5 17a8.5 8.5 0 1 1 15 0"/><path d="M12 14.5 15.8 9.8"/><circle cx="12" cy="14.5" r="1.4" fill="currentColor" stroke="none"/>',
  },
  building: {
    body: '<rect x="4" y="4" width="16" height="17" rx="1.5"/><path d="M9 21v-4h6v4M8.5 8.5h1M14.5 8.5h1M8.5 12.5h1M14.5 12.5h1"/>',
  },
  navigation: {
    filled: true,
    body: '<polygon points="12 3 19 20 12 16.5 5 20 12 3" fill="currentColor" stroke="none"/>',
  },
  lock: {
    body: '<rect x="5" y="11" width="14" height="9.5" rx="2"/><path d="M8 11V7.5a4 4 0 0 1 8 0V11"/>',
  },
  unlock: {
    body: '<rect x="5" y="11" width="14" height="9.5" rx="2"/><path d="M8 11V7.5a4 4 0 0 1 7.6-1.7"/>',
  },
  layers: {
    body: '<polygon points="12 3.5 21 8.5 12 13.5 3 8.5 12 3.5"/><path d="m3 13 9 5 9-5"/><path d="m3 17 9 5 9-5"/>',
  },
  alert: {
    body: '<circle cx="12" cy="12" r="9"/><path d="M12 8v4.5"/><circle cx="12" cy="16" r="1" fill="currentColor" stroke="none"/>',
  },
};

export function renderIcon(name: IconName, size = 18, extraClass = ''): string {
  const def = ICONS[name];
  const viewBox = def.viewBox ?? '0 0 24 24';
  const cls = extraClass ? `busu-icon ${extraClass}` : 'busu-icon';
  const strokeAttrs = def.filled
    ? ''
    : ' fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"';
  return `<svg class="${cls}" width="${size}" height="${size}" viewBox="${viewBox}"${strokeAttrs} aria-hidden="true" focusable="false">${def.body}</svg>`;
}
