import type { Variants } from '../games'

export const variants: Variants['variants'] = [{}, { buy: 'deep' }, { buy: 'midnight' }]
export const bad: Variants['bad'] = [{ buy: true }, { buy: null }, { buy: 'trench' }, { ante: true }, { buy: ['deep'] }]
