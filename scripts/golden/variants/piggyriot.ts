import type { Variants } from '../games'

export const variants: Variants['variants'] = [{}, { buy: 'red' }, { buy: 'blue' }, { buy: 'gold' }, { buy: 'riot' }]
export const bad: Variants['bad'] = [{ buy: true }, { buy: null }, { buy: 'red-blue' }, { buy: ['red'] }, { ante: true }]
