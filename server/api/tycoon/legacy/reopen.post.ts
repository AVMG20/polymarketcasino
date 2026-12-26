import type { TycoonActionResponse } from '#shared/tycoon'
import { parseReopenBody, reopenCasino } from '#server/utils/legacy'
import { requirePlayerId } from '#server/utils/session'

/** POST /api/tycoon/legacy/reopen { city }: sell the finished casino and open one in another city (the World Tour). */
export default defineEventHandler(async (event): Promise<TycoonActionResponse> => {
    const playerId = await requirePlayerId(event)
    return reopenCasino(playerId, parseReopenBody(await readBody(event)))
})
