// Ember Portals figures shown in the rules, measured with
// `go run ./cmd/rtp` in backend/ (paid spins, ante and buy; the split with
// `bun scripts/emberportals-rtp.ts`).
// Re-measure and update these whenever the math in
// shared/slots/emberportals changes.
export const EP_STATS = {
    rounds: '300 million',
    rtp: 0.978,
    baseRtp: 0.288,
    freeSpinsRtp: 0.69,
    anteRtp: 0.972,
    buyRtp: 0.974,
    /** Share of spins with at least one winning cluster. */
    hitRate: 0.27,
    freeSpinsOdds: 159,
    anteFreeSpinsOdds: 120,
    volatility: 5
} as const
