import type { Component } from 'vue'
import { Armchair, BadgeDollarSign, CarFront, Coins, Diamond, Disc3, Droplets, Fence, FerrisWheel, Fish, Flame, Flower2, LampFloor, Martini, Music, Piano, PersonStanding, RectangleHorizontal, Snowflake, Sofa, Sprout, Square, Telescope, TreePalm, Trophy, Waves, Wine, Zap } from 'lucide-vue-next'
import { findDecor, type DecorType } from '#shared/decor'

/** A decoration's picture in the menus until the floor's own art is used: an icon on its colour. */
export const DECOR_ICONS: Record<DecorType, { icon: Component, color: string }> = {
    'plant': { icon: Sprout, color: '#3fae5a' },
    'flowers': { icon: Flower2, color: '#ff7ab0' },
    'palm': { icon: TreePalm, color: '#2f9e6e' },
    'lamp': { icon: LampFloor, color: '#e8a33a' },
    'rope': { icon: Fence, color: '#c23a55' },
    'rug': { icon: Square, color: '#9a3b5e' },
    'neon': { icon: Zap, color: '#ff4fd8' },
    'sofa': { icon: Sofa, color: '#7a4fd0' },
    'statue': { icon: PersonStanding, color: '#a9a2b8' },
    'fountain': { icon: Droplets, color: '#3aa0e8' },
    'piano': { icon: Piano, color: '#3a3150' },
    'bar': { icon: Wine, color: '#8a4a2a' },
    'golden-statue': { icon: Trophy, color: '#e8a800' },
    'jackpot-sign': { icon: BadgeDollarSign, color: '#ff3b5c' },
    'aquarium': { icon: Fish, color: '#1f8fd0' },
    'grand-piano': { icon: Music, color: '#2a2140' },
    'grand-fountain': { icon: Waves, color: '#2fb8d8' },
    'champagne-bar': { icon: Martini, color: '#d8a040' },
    'red-carpet': { icon: RectangleHorizontal, color: '#d0233c' },
    'diamond-display': { icon: Diamond, color: '#5fd0f0' },
    'showcase-car': { icon: CarFront, color: '#e83a3a' },
    'vip-booth': { icon: Armchair, color: '#8a2a5a' },
    'gold-slot': { icon: Coins, color: '#e8b400' },
    'ice-sculpture': { icon: Snowflake, color: '#9ad8f0' },
    'lounger': { icon: Armchair, color: '#38bdf8' },
    'firepit': { icon: Flame, color: '#ff7a2e' },
    'telescope': { icon: Telescope, color: '#6d84d8' },
    'cocktail-cart': { icon: Martini, color: '#ff5fa2' },
    'pool': { icon: Waves, color: '#22b8e6' },
    'dj-booth': { icon: Disc3, color: '#a855f7' },
    'ferris-wheel': { icon: FerrisWheel, color: '#ff5470' },
    'trophy-polynux': { icon: Trophy, color: '#a879ff' },
    'trophy-neon': { icon: Trophy, color: '#22d3ee' },
    'trophy-dunes': { icon: Trophy, color: '#f59e0b' },
    'trophy-isla': { icon: Trophy, color: '#10b981' },
    'trophy-alps': { icon: Trophy, color: '#93c5fd' },
    'trophy-orbit': { icon: Trophy, color: '#8b5cf6' }
}

export function decorName(type: DecorType): string {
    return findDecor(type)?.name ?? type
}
