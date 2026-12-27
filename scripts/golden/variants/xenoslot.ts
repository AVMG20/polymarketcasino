import type { Variants } from '../games'

export const variants: Variants['variants'] = [{}, { buy: true }, { buy: false }]
export const bad: Variants['bad'] = [{ buy: 1 }, { buy: null }, { buy: 'true' }, { ante: true }, { buy: true, bet: 10 }]
