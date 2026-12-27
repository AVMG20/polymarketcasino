import type { Variants } from '../games'

export const variants: Variants['variants'] = [{}, { ante: true }, { buy: true }, { ante: false, buy: false }]
export const bad: Variants['bad'] = [{ ante: true, buy: true }, { ante: 1 }, { ante: null }, { buy: 'yes' }, { buy: null }]
export const samples = 2
