/**
 * Data-driven Mauritius island theme registry for Crown Jewels.
 * To add a new island theme in the future, append one object here
 * and drop a 16:9 image into assets/.
 */
export const THEMES = [
  {
    id: 'le-morne-sunset',
    name: 'Le Morne',
    subtitle: 'Golden hour over the lagoon',
    image: 'assets/bg-lemorne.jpg',
    swatch: ['#0f3e46', '#e89d54', '#1d1c30'],
    ambientType: 'sunmotes',
    css: {
      '--bg-deep': '#0f232c',
      '--surface': 'rgba(11, 29, 38, 0.72)',
      '--surface-strong': 'rgba(9, 24, 33, 0.86)',
      '--surface-soft': 'rgba(255, 244, 224, 0.08)',
      '--line': 'rgba(246, 206, 134, 0.28)',
      '--line-strong': 'rgba(246, 206, 134, 0.62)',
      '--accent': '#f0b95b',
      '--accent-bright': '#ffe0a3',
      '--accent-deep': '#b87624',
      '--accent-ink': '#1c1206',
      '--text-main': '#fcf6ea',
      '--text-muted': '#d6cbb9',
      '--danger': '#ff7466',
      '--success': '#63e3a6',
      '--scrim': 'linear-gradient(180deg, rgba(10, 22, 32, 0.28) 0%, rgba(10, 22, 32, 0.14) 45%, rgba(10, 22, 32, 0.56) 100%)',
      '--board-backing': 'rgba(9, 24, 34, 0.78)',
      '--shadow-accent': 'rgba(240, 185, 91, 0.34)',
    },
    canvas: {
      cellEven: 'rgba(255, 242, 214, 0.075)',
      cellOdd: 'rgba(6, 18, 28, 0.34)',
      cellBorder: 'rgba(245, 208, 138, 0.11)',
      frameOuter: '#4c3216',
      frameMid: '#c48f3e',
      frameInner: '#f7d996',
      particleColors: ['rgba(255,220,148,0.42)', 'rgba(255,176,120,0.28)', 'rgba(255,248,230,0.32)'],
      hintColor: '#ffe082',
      chainColor: '#ffd166',
      chainGlow: 'rgba(255, 198, 86, 0.85)',
    },
  },
  {
    id: 'lagoon-sanctuary',
    name: 'Lagoon',
    subtitle: 'Clear turquoise reef water',
    image: 'assets/bg-lagoon.jpg',
    swatch: ['#0a5c64', '#7ce7db', '#0b2f35'],
    ambientType: 'caustics',
    css: {
      '--bg-deep': '#082c32',
      '--surface': 'rgba(7, 36, 42, 0.74)',
      '--surface-strong': 'rgba(6, 30, 36, 0.88)',
      '--surface-soft': 'rgba(220, 252, 248, 0.09)',
      '--line': 'rgba(130, 232, 224, 0.28)',
      '--line-strong': 'rgba(155, 245, 235, 0.62)',
      '--accent': '#6ee6d7',
      '--accent-bright': '#c8fff6',
      '--accent-deep': '#1d9b92',
      '--accent-ink': '#052224',
      '--text-main': '#f4fbfa',
      '--text-muted': '#c0dedb',
      '--danger': '#ff7b73',
      '--success': '#74f2b3',
      '--scrim': 'linear-gradient(180deg, rgba(6, 34, 40, 0.24) 0%, rgba(6, 34, 40, 0.14) 48%, rgba(6, 34, 40, 0.56) 100%)',
      '--board-backing': 'rgba(6, 30, 36, 0.78)',
      '--shadow-accent': 'rgba(110, 230, 215, 0.34)',
    },
    canvas: {
      cellEven: 'rgba(210, 252, 248, 0.08)',
      cellOdd: 'rgba(4, 24, 30, 0.34)',
      cellBorder: 'rgba(145, 235, 226, 0.12)',
      frameOuter: '#284a4d',
      frameMid: '#71b9b8',
      frameInner: '#d8faf6',
      particleColors: ['rgba(200,255,248,0.44)', 'rgba(120,235,220,0.3)', 'rgba(255,246,214,0.28)'],
      hintColor: '#b0fff2',
      chainColor: '#76ffe8',
      chainGlow: 'rgba(92, 240, 218, 0.85)',
    },
  },
  {
    id: 'grand-baie-night',
    name: 'Grand Baie',
    subtitle: 'Lantern light under island stars',
    image: 'assets/bg-starlight.jpg',
    swatch: ['#0b1636', '#f2b866', '#060a1e'],
    ambientType: 'stars',
    css: {
      '--bg-deep': '#070d20',
      '--surface': 'rgba(9, 16, 38, 0.74)',
      '--surface-strong': 'rgba(7, 13, 30, 0.88)',
      '--surface-soft': 'rgba(255, 230, 185, 0.08)',
      '--line': 'rgba(244, 198, 120, 0.28)',
      '--line-strong': 'rgba(244, 206, 138, 0.62)',
      '--accent': '#f2bd6b',
      '--accent-bright': '#ffe3ad',
      '--accent-deep': '#ad7324',
      '--accent-ink': '#1b1104',
      '--text-main': '#f8f5ee',
      '--text-muted': '#c3c8da',
      '--danger': '#ff7582',
      '--success': '#6cf0b9',
      '--scrim': 'linear-gradient(180deg, rgba(6, 11, 28, 0.24) 0%, rgba(6, 11, 28, 0.14) 48%, rgba(6, 11, 28, 0.56) 100%)',
      '--board-backing': 'rgba(6, 12, 30, 0.8)',
      '--shadow-accent': 'rgba(242, 189, 107, 0.34)',
    },
    canvas: {
      cellEven: 'rgba(255, 236, 195, 0.065)',
      cellOdd: 'rgba(4, 8, 22, 0.38)',
      cellBorder: 'rgba(235, 194, 118, 0.11)',
      frameOuter: '#352a1b',
      frameMid: '#aa8546',
      frameInner: '#f5d99d',
      particleColors: ['rgba(255,246,214,0.62)', 'rgba(170,210,255,0.42)', 'rgba(255,204,128,0.38)'],
      hintColor: '#ffe09e',
      chainColor: '#ffd480',
      chainGlow: 'rgba(255, 202, 102, 0.88)',
    },
  },
];

export function getThemeById(id) {
  return THEMES.find((t) => t.id === id) || THEMES[0];
}

export function applyThemeToDOM(theme) {
  const root = document.documentElement;
  Object.entries(theme.css).forEach(([key, value]) => {
    root.style.setProperty(key, value);
  });
  root.dataset.theme = theme.id;
}
