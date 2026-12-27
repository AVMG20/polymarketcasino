import type { Variants } from '../games'

export const variants: Variants['variants'] = [{}, { feature: 'bonusHunt' }, { feature: 'buyFreeSpins' }, { feature: null, unknown: 1 }]
export const bad: Variants['bad'] = [{ feature: 'ante' }, { feature: true }, { feature: '' }, { feature: ['bonusHunt'] }]
export const samples = 2
