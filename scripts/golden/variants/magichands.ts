const tiles = (n: number, from = 0) => Array.from({ length: n }, (_, i) => (i * 7 + from) % 40)
export const variants = [{ placements: [0] }, { placements: [39] }, { placements: [12, 3, 30] }, { placements: tiles(20) }, { placements: tiles(40, 5) }]
export const bad = [
    {}, { placements: null }, { placements: [] }, { placements: 'x' }, { placements: {} }, { placements: tiles(41) }, { placements: [40] }, { placements: [-1] }, { placements: [1.5] }, { placements: ['1'] }, { placements: [null] },
    { placements: [1, 1] }, { placements: [3, 3, 40] }
]
export const volume = 20_000
