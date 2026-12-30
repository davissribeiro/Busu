import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { renderIcon, type IconName } from '../src/ui/icons.ts';

const UI_FILES = [
  'index.html',
  'src/main.ts',
  'src/style.css',
  'src/ui/app.ts',
  'src/ui/dom.ts',
  'src/ui/icons.ts',
  'src/ui/live-map.ts',
  'src/ui/map-picker.ts',
  'src/ui/place-modal.ts',
] as const;

const EMOJI_AND_DINGBAT_RE = /[\p{Extended_Pictographic}\u2600-\u27BF]/gu;

describe('Etapa 11 — Identidade visual do Busu, zero emojis e ícones SVG', () => {
  it('não contém emojis ou dingbats em nenhum arquivo de interface, CSS ou mapa', () => {
    const violations: string[] = [];

    for (const relPath of UI_FILES) {
      const content = readFileSync(resolve(process.cwd(), relPath), 'utf8');
      const lines = content.split('\n');
      lines.forEach((line, idx) => {
        // Allow standard OSM/CARTO copyright symbol ©
        const sanitized = line.replace(/©/g, '');
        const matches = sanitized.match(EMOJI_AND_DINGBAT_RE);
        if (matches && matches.length > 0) {
          violations.push(`${relPath}:${idx + 1}: ${matches.join(' ')}`);
        }
      });
    }

    expect(violations).toEqual([]);
  });

  it('gera SVGs inline minimalistas válidos e sem emojis na biblioteca interna de ícones', () => {
    const sampleIcons: IconName[] = [
      'brandMark',
      'home',
      'compass',
      'bus',
      'settings',
      'search',
      'sun',
      'moon',
      'themeAuto',
      'briefcase',
      'pin',
      'crosshair',
      'map',
      'swap',
      'clock',
      'timer',
      'walk',
      'transfer',
      'star',
      'starFilled',
      'refresh',
      'expand',
      'collapse',
      'recenter',
      'download',
      'copy',
      'upload',
      'close',
      'check',
      'radar',
      'gauge',
      'building',
      'navigation',
    ];

    for (const name of sampleIcons) {
      const svg = renderIcon(name, 18);
      expect(svg).toContain('<svg ');
      expect(svg).toContain('aria-hidden="true"');
      expect(svg).toContain('</svg>');
      expect(svg.match(EMOJI_AND_DINGBAT_RE)).toBeNull();
    }
  });

  it('removeu o banner verde Recomendado acima do mapa, destacou linhas favoritas e renomeou Trajetos favoritos', () => {
    const appSource = readFileSync(resolve(process.cwd(), 'src/ui/app.ts'), 'utf8');
    const htmlSource = readFileSync(resolve(process.cwd(), 'index.html'), 'utf8');
    const cssSource = readFileSync(resolve(process.cwd(), 'src/style.css'), 'utf8');

    // Fonts Plus Jakarta Sans + JetBrains Mono configured
    expect(htmlSource).toContain('Plus+Jakarta+Sans');
    expect(htmlSource).toContain('JetBrains+Mono');
    expect(cssSource).toContain("'Plus Jakarta Sans'");
    expect(cssSource).toContain("'JetBrains Mono'");

    // Redundant rec-banner removed
    expect(appSource).not.toContain('rec-banner');
    expect(cssSource).not.toContain('.rec-banner');

    // Trajetos frequentes renamed to Trajetos favoritos in UI copy while keeping frequentTrips key
    expect(appSource).toContain('Trajetos favoritos');
    expect(appSource).not.toContain('Trajetos frequentes');
    expect(appSource).not.toContain('trajetos frequentes');
    expect(appSource).not.toContain('trajeto frequente');
    expect(appSource).toContain('frequentTrips');

    // Favorite lines dedicated section and distinct styling in Lines tab
    expect(appSource).toContain('Suas linhas favoritas');
    expect(appSource).toContain('fav-lines-card');
    expect(appSource).toContain('is-favorite');
    expect(cssSource).toContain('.fav-lines-card');
    expect(cssSource).toContain('.list-item-btn.is-favorite');
  });
});
