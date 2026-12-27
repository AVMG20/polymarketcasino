import type { Variants } from '../games'

export const variants: Variants['variants'] = [{}, { feature: 'buyBonus' }]

export const bad: Variants['bad'] = [
    { feature: null }, { feature: '' }, { feature: 'buy' }, { feature: 1 }, { feature: true }, { feature: ['buyBonus'] }, { feature: {} },
    { buy: true }, { feature: 'buyBonus', extra: 1 }
]
