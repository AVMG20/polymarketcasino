import type { TycoonActionResponse } from '#shared/tycoon'
import { buyPerk, parsePerkBody } from '#server/utils/legacy'
import { requirePlayerId } from '#server/utils/session'

/** POST /api/tycoon/legacy/perk { perk }: the next rank of a perk, paid in crowns. */
export default defineEventHandler(async (event): Promise<TycoonActionResponse> => {
    const playerId = await requirePlayerId(event)
    return buyPerk(playerId, parsePerkBody(await readBody(event)))
})
