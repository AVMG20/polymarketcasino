import type { Variants } from '../games'

export const variants: Variants['variants'] = [{}, { buy: 'light' }, { buy: 'night' }, { buy: 'score' }, { buy: null }, { other: 1 }]

export const bad: Variants['bad'] = [{ buy: '' }, { buy: 'bonus' }, { buy: 1 }, { buy: true }, { buy: false }, { buy: ['light'] }, { buy: {} }]
