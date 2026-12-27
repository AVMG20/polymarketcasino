import type { Variants } from '../games'

export const variants: Variants['variants'] = [{}, { feature: 'buyFreeSpins' }, { feature: 'superBonus' }, { feature: 'bonusChance' }, { feature: null }, { other: 1 }]

export const bad: Variants['bad'] = [{ feature: '' }, { feature: 'buyBonus' }, { feature: 1 }, { feature: true }, { feature: false }, { feature: ['superBonus'] }, { feature: {} }]
