import type { Variants } from '../games'

export const variants: Variants['variants'] = [{}, { buy: 'dig' }, { buy: 'bonus' }, { buy: null }, { other: 1 }]

export const bad: Variants['bad'] = [{ buy: '' }, { buy: 'night' }, { buy: 1 }, { buy: true }, { buy: false }, { buy: ['dig'] }, { buy: {} }]
