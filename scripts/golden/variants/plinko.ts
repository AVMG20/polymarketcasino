import { PLINKO_RISKS } from '../../../shared/games/plinko'

export const variants = [
    {}, { rows: null, risk: null, balls: null }, { balls: 10 },
    ...PLINKO_RISKS.flatMap(risk => Array.from({ length: 9 }, (_, i) => ({ risk, rows: 8 + i, balls: 1 + (i * 3) % 10 })))
]
export const bad = [
    { rows: 7 }, { rows: 17 }, { rows: 8.5 }, { rows: '8' }, { rows: true }, { risk: 'High' }, { risk: 1 }, { risk: '' }, { risk: [] },
    { balls: 0 }, { balls: 11 }, { balls: 1.5 }, { balls: '2' }, { balls: -1 }, { rows: 7, risk: 'x', balls: 0 }, { risk: 'x', balls: 0 }
]
export const volume = 1_500
export const samples = 1
