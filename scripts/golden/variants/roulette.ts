const one = (kind: unknown, value?: unknown, amount: unknown = 10) => ({ kind, ...(value === undefined ? {} : { value }), amount })
const straights = (n: number) => Array.from({ length: n }, (_, i) => one('straight', i % 37, 10 + i / 8))
export const variants = [
    { bets: [one('red'), one('black', 7, 12.5), one('odd', null, 100.0001), one('even', 'x', 20), one('low', undefined, 33.3333), one('high', undefined, 1000)] },
    { bets: [1, 2, 3].flatMap(v => [one('dozen', v, 10 + v), one('column', v, 20.5 * v)]) },
    { bets: straights(37) },
    { bets: [...straights(160 - 3), one('red'), one('dozen', 1), one('column', 3)] },
    { bets: [one('straight', 18, 0.1), one('red', undefined, 50), one('straight', 18, 0.2), one('straight', 18, 9.7)] },
    { bets: [one('red', undefined, 500_000), one('black', undefined, 500_000)] },
    { bets: [one('straight', 0, 1_000_000)] },
    { bets: [one('straight', -0, 10), one('straight', 0, 5.5)] },
    { bets: [one('column', 1, 2137.4242)], other: true }
]
export const bad = [
    {}, { bets: null }, { bets: [] }, { bets: {} }, { bets: 'red' }, { bets: [null] }, { bets: [5] }, { bets: ['red'] }, { bets: [[]] }, { bets: [{}] },
    { bets: [one('red', undefined, 0)] }, { bets: [one('red', undefined, -10)] }, { bets: [one('red', undefined, '10')] }, { bets: [one('red', undefined, 10.00001)] }, { bets: [one('red', undefined, null)] }, { bets: [one('red', undefined, 1e300)] },
    { bets: [one('red', undefined, 9.9999)] }, { bets: [one('red'), one('black', undefined, 5)] }, { bets: [one('red', undefined, 1_000_000.0001)] }, { bets: [one('red', undefined, 600_000), one('black', undefined, 600_000)] },
    { bets: [one('red', undefined, 5), one('black', undefined, 1_000_000)] },
    { bets: [one('split')] }, { bets: [one(undefined)] }, { bets: [one(null)] }, { bets: [one(7)] }, { bets: [one(['red'])] }, { bets: [one('split', 'x', 0)] },
    { bets: [one('straight')] }, { bets: [one('straight', null)] }, { bets: [one('straight', '7')] }, { bets: [one('straight', 37)] }, { bets: [one('straight', -1)] }, { bets: [one('straight', 1.5)] }, { bets: [one('straight', 'x', 0)] }, { bets: [one('straight', 99, 0)] },
    { bets: [one('dozen', 0)] }, { bets: [one('dozen', 4)] }, { bets: [one('dozen', 1.5)] }, { bets: [one('dozen')] }, { bets: [one('column', 4)] }, { bets: [one('column', '1')] },
    { bets: straights(161) }, { bets: Array.from({ length: 161 }, () => 5) }, { bets: [...straights(37), one('red'), one('black'), one('odd'), one('even')] }
]
export const volume = 1_500
