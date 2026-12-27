import type { Variants } from '../games'

export const variants: Variants['variants'] = [{}, { feature: 'buyFreeSpins' }, { feature: 'buyDive' }]

export const bad: Variants['bad'] = [
    { feature: null }, { feature: '' }, { feature: 'buyBonus' }, { feature: 1 }, { feature: true }, { feature: ['buyDive'] }, { feature: {} },
    { buy: true }, { feature: 'buyDive', extra: 1 }
]
