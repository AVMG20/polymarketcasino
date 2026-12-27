import type { Variants } from '../games'

export const variants: Variants['variants'] = [{}, { buy: true }, { buy: false }, { other: 1 }]

export const bad: Variants['bad'] = [{ buy: null }, { buy: 'true' }, { buy: 1 }, { buy: 0 }, { buy: '' }, { buy: [true] }, { buy: {} }]
