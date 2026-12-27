import type { Variants } from '../games'

export const variants: Variants['variants'] = [{}, { mode: 'normal' }, { mode: 'safe' }, { mode: null, unknown: 1 }]
export const bad: Variants['bad'] = [{ mode: 'Safe' }, { mode: '' }, { mode: 0 }, { mode: false }, { mode: ['safe'] }]
