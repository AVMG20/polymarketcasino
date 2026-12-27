import type { Variants } from '../games'

export const variants: Variants['variants'] = [{}, { buy: 'wheel' }, { buy: 'nova' }]
export const bad: Variants['bad'] = [{ buy: true }, { buy: null }, { buy: 'spins' }, { ante: true }, { buy: ['nova'] }]
