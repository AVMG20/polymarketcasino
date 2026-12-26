// Control bar colour sets, one per slot. Layout and behaviour are shared
// (SlotControlBar); only these values differ.
import type { SlotTheme } from '~/utils/slots/slot-controls'

/**
 * Xeno Slot: semantic cockpit controls around the illustrated space stage. The
 * game root defines the old site's --ui-* tokens; the fallbacks (the old dark
 * theme) cover the dialogs teleported to <body>.
 */
export const XENO_BAR_THEME: SlotTheme = {
    accent: 'var(--ui-primary, #00dc82)',
    accentDeep: 'color-mix(in srgb, var(--ui-primary, #00dc82) 65%, var(--ui-bg, var(--background)))',
    onAccent: 'var(--ui-bg, var(--background))',
    surface: 'var(--ui-bg-muted, var(--card))',
    control: 'var(--ui-bg-elevated, var(--muted))',
    line: 'var(--ui-border-accented, var(--input))',
    text: 'var(--ui-text-highlighted, var(--foreground))',
    muted: 'var(--ui-text-muted, var(--muted-foreground))',
    win: 'var(--ui-primary, #00dc82)',
    buy: 'var(--ui-secondary, #51a2ff)',
    onBuy: 'var(--ui-bg, var(--background))',
    panel: 'var(--ui-bg, var(--background))',
    font: '\'Orbitron\', system-ui, sans-serif',
    numberFont: '\'Chakra Petch\', system-ui, sans-serif'
}

/** Candy Madness: bubblegum pink on plum. */
export const CANDY_BAR_THEME: SlotTheme = {
    accent: '#ff4fa3',
    accentDeep: '#b0126a',
    onAccent: '#ffffff',
    surface: 'rgba(74, 11, 61, 0.62)',
    control: 'rgba(255, 255, 255, 0.14)',
    line: 'rgba(255, 214, 240, 0.25)',
    text: '#fff5fb',
    muted: '#f7b3d9',
    win: '#ffe066',
    buy: '#ffd23a',
    onBuy: '#5a0a3c',
    panel: '#4a0b3d',
    font: '\'Fredoka\', system-ui, sans-serif',
    numberFont: '\'Lilita One\', \'Fredoka\', system-ui, sans-serif'
}

/** Aether Gates: gilded gold on night sky. */
export const AETHER_BAR_THEME: SlotTheme = {
    accent: '#f5c542',
    accentDeep: '#9a5b06',
    onAccent: '#2a1700',
    surface: 'rgba(9, 15, 40, 0.66)',
    control: 'rgba(253, 230, 138, 0.1)',
    line: 'rgba(253, 230, 138, 0.24)',
    text: '#fef3c7',
    muted: '#b8b3a0',
    win: '#fde68a',
    buy: '#5eead4',
    onBuy: '#062a2a',
    panel: '#0f1838',
    font: '\'Cinzel\', Georgia, serif',
    numberFont: '\'Cinzel\', Georgia, serif'
}

/** Fire in the Hole: lamp flame on mine timber. */
export const FIRE_BAR_THEME: SlotTheme = {
    accent: '#ff8a2a',
    accentDeep: '#a33a0c',
    onAccent: '#2a1204',
    surface: 'rgba(28, 16, 8, 0.72)',
    control: 'rgba(255, 214, 170, 0.1)',
    line: 'rgba(255, 200, 140, 0.22)',
    text: '#fbe9d0',
    muted: '#c9a47e',
    win: '#ffc857',
    buy: '#e5484d',
    onBuy: '#fff1e6',
    panel: '#2a1a0f',
    font: '\'Bricolage Grotesque\', system-ui, sans-serif',
    numberFont: '\'Lilita One\', system-ui, sans-serif'
}

/** Book of Shadows: occult gold on black velvet. */
export const SHADOWS_BAR_THEME: SlotTheme = {
    accent: '#e9b95c',
    accentDeep: '#7a4a12',
    onAccent: '#1d1206',
    surface: 'rgba(12, 7, 10, 0.72)',
    control: 'rgba(240, 195, 106, 0.1)',
    line: 'rgba(240, 195, 106, 0.24)',
    text: '#f5e6c8',
    muted: '#b39a74',
    win: '#f0c36a',
    buy: '#b3202a',
    onBuy: '#ffe7b0',
    panel: '#1a0f14',
    font: 'Cinzel, Georgia, serif',
    numberFont: 'Cinzel, Georgia, serif'
}

/** Spiñata: crepe pink on paper (its autoplay dialog only; the game has its own console). */
export const SPINATA_BAR_THEME: SlotTheme = {
    accent: '#f51f6d',
    accentDeep: '#c40f52',
    onAccent: '#fffaf0',
    surface: '#e8b987',
    control: 'rgba(143, 82, 34, 0.14)',
    line: 'rgba(143, 82, 34, 0.35)',
    text: '#43152f',
    muted: '#8a5a4a',
    win: '#c40f52',
    buy: '#f51f6d',
    onBuy: '#fffaf0',
    panel: '#fff3da',
    font: '\'Bricolage Grotesque\', system-ui, sans-serif',
    numberFont: '\'Lilita One\', \'Arial Black\', sans-serif'
}

/** Trash Panda Heist: semantic controls around the illustrated night stage. */
// The old site's Nuxt UI tokens, on the casino's (the dialogs are teleported,
// so the game's own --ui-* aliases don't reach them).
export const TRASH_BAR_THEME: SlotTheme = {
    accent: 'var(--primary)',
    accentDeep: 'color-mix(in srgb, var(--primary) 65%, var(--background))',
    onAccent: 'var(--background)',
    surface: 'color-mix(in oklch, var(--muted) 50%, var(--background))',
    control: 'var(--muted)',
    line: 'var(--input)',
    text: 'var(--foreground)',
    muted: 'var(--muted-foreground)',
    win: 'var(--primary)',
    buy: 'var(--primary)',
    onBuy: 'var(--background)',
    panel: 'var(--background)',
    font: '\'Fredoka\', system-ui, sans-serif',
    numberFont: '\'Lilita One\', \'Fredoka\', system-ui, sans-serif'
}

/**
 * Ember Portals: the bar docks into the carved stone cabinet, so its own
 * surface is transparent; gold trim, fire-orange actions, teal runes.
 */
export const EMBER_BAR_THEME: SlotTheme = {
    accent: '#ff8a1f',
    accentDeep: '#b8390c',
    onAccent: '#2a0a02',
    surface: 'transparent',
    control: 'rgba(12, 10, 36, 0.72)',
    line: 'rgba(232, 181, 74, 0.35)',
    text: '#f4ecd8',
    muted: '#b9a57a',
    win: '#ffc247',
    buy: '#ff8a1f',
    onBuy: '#2a0a02',
    panel: '#16123a',
    font: '\'Nunito\', system-ui, sans-serif',
    numberFont: '\'Cinzel\', Georgia, serif'
}

/** Supernova 7s: the dialogs of a red lacquer cabinet (its console is its own component). */
export const NOVA_BAR_THEME: SlotTheme = {
    accent: '#ff9d2e',
    accentDeep: '#c4400c',
    onAccent: '#2a0505',
    surface: 'rgba(38, 5, 9, 0.9)',
    control: 'rgba(255, 214, 170, 0.09)',
    line: 'rgba(255, 200, 150, 0.3)',
    text: '#ffeeda',
    muted: '#cfa58c',
    win: '#ffc06a',
    buy: '#ff9d2e',
    onBuy: '#2a0505',
    panel: 'linear-gradient(180deg, #3a070d, #1a0306)',
    font: 'Inter, system-ui, sans-serif',
    numberFont: 'Audiowide, system-ui, sans-serif'
}

/** Kraken Ways: lamp brass on deep water. Only its dialogs use this; the console is part of the bathysphere. */
export const KRAKEN_BAR_THEME: SlotTheme = {
    accent: '#ffb45e',
    accentDeep: '#c2560f',
    onAccent: '#241003',
    surface: '#04161f',
    control: 'rgba(116, 206, 214, 0.1)',
    line: 'rgba(224, 162, 90, 0.32)',
    text: '#fbeeda',
    muted: '#93b3b6',
    win: '#ffc67a',
    buy: '#e5261c',
    onBuy: '#fff1e0',
    panel: 'linear-gradient(180deg, #0a3340, #04141d)',
    font: '\'Inter\', system-ui, sans-serif',
    numberFont: '\'Alfa Slab One\', Georgia, serif'
}

/** Piggy Riot: glazed crimson on cream enamel (its dialogs only; the game has its own console). */
export const PIGGY_BAR_THEME: SlotTheme = {
    accent: '#d8203c',
    accentDeep: '#a30d28',
    onAccent: '#fff6e6',
    surface: '#f8dccb',
    control: 'rgba(150, 40, 45, 0.1)',
    line: 'rgba(150, 70, 40, 0.35)',
    text: '#4a0f1c',
    muted: '#9a5a50',
    win: '#b0102c',
    buy: '#d8203c',
    onBuy: '#fff6e6',
    panel: '#fff1de',
    font: '\'Bricolage Grotesque\', system-ui, sans-serif',
    numberFont: '\'Alfa Slab One\', Georgia, serif'
}
