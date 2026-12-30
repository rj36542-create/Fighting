/**
 * Locked tactile-tabletop and UI colours.
 * Warm wood + ink panel base, gold arcade accents, cyan/red corner colours.
 */
export const PALETTE = {
  // Ink + paper
  ink: '#141824',
  inkSoft: '#1e2536',
  panel: '#1b2233',
  panelEdge: '#0d111b',
  cream: '#f6ead2',
  paper: '#fff7e6',
  white: '#ffffff',

  // Arcade accents
  gold: '#ffcf3f',
  goldDeep: '#f59f1b',
  red: '#ff5a4e',
  redDeep: '#c9312c',
  cyan: '#32d6ff',
  cyanDeep: '#0d8fc4',
  green: '#4ade80',
  greenDeep: '#15803d',
  purple: '#c084fc',

  // Table + arenas
  table: '#2c1a11',
  tableDark: '#17100c',
  tableGlow: '#5a3520',
  wood: '#b9773f',
  woodDark: '#7c4a26',
  woodLight: '#d79a5c',
  stone: '#77808f',
  stoneDark: '#3c4552',
  stoneLight: '#a9b3c2',
  lavaArena: '#3a2426',
  lavaDark: '#1d1214',
  lavaGlow: '#ff7a2f',
  ice: '#bfe9f7',
  iceDark: '#6aa9c4',
  iceLight: '#e8fbff',

  // Grounded contact shadow (spec: rgba(15, 20, 30, 0.38))
  shadow: 'rgba(15, 20, 30, 0.38)',
  shadowSoft: 'rgba(15, 20, 30, 0.22)',
  shade: 'rgba(10, 12, 20, 0.28)',
  highlight: 'rgba(255, 255, 255, 0.35)',

  // HUD
  hpBack: '#241a1a',
  hpGreen: '#4ade80',
  hpAmber: '#ffcf3f',
  hpRed: '#ff5a4e',
  hpLag: '#fff1b8',
} as const;

export type PaletteKey = keyof typeof PALETTE;

/** Arena theme colours keyed by the four textured tabletop arenas. */
export const ARENA_PALETTES = {
  wood: { base: PALETTE.wood, dark: PALETTE.woodDark, light: PALETTE.woodLight, glow: '#ffb56b' },
  stone: { base: PALETTE.stone, dark: PALETTE.stoneDark, light: PALETTE.stoneLight, glow: '#cfe0ff' },
  lava: { base: PALETTE.lavaArena, dark: PALETTE.lavaDark, light: '#7a3a2a', glow: PALETTE.lavaGlow },
  ice: { base: PALETTE.ice, dark: PALETTE.iceDark, light: PALETTE.iceLight, glow: '#ffffff' },
} as const;
