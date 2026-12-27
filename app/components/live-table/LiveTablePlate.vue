<script setup lang="ts">
import { Check, WifiOff } from 'lucide-vue-next'
import { formatCoins } from '#shared/money'
import type { SeatView } from '#shared/tables/protocol'

/**
 * Another player at the table: face, name and how their session goes, with what they say in a bubble over it.
 * `result` floats off the plate when their bets are settled.
 */
const props = defineProps<{
    seat: SeatView<unknown>
    /** How their session goes, as far as the table has shown it. */
    standing?: { net: number, streak: number }
    turn?: boolean
    ready?: boolean
    small?: boolean
    /** On a phone the bet stands where the session's total was. */
    stake?: number
    bubble?: string | null
    /** Net of the round, once the table has shown it. */
    result?: number | null
}>()
const net = computed(() => props.standing?.net ?? props.seat.sessionNet)
const streak = computed(() => props.standing?.streak ?? props.seat.winStreak)
/** One or two emoji are a reaction: they pop up big. */
const emoji = computed(() => !!props.bubble && props.bubble.length <= 8 && !/[\p{L}\p{N}]/u.test(props.bubble))
</script>

<template>
  <div class="lt-plate" :class="{ turn, away: !seat.connected || (seat.sittingOut && !stake), small }">
    <span class="av">
      <TableAvatar :name="seat.name" :image="seat.image" :size="small ? 28 : 40" />
      <WifiOff v-if="!seat.connected" class="badge off size-4" :stroke-width="3" />
      <Check v-else-if="ready" class="badge ready size-4" :stroke-width="4" />
    </span>
    <span class="who">
      <span class="nm">{{ seat.name }}</span>
      <span v-if="small && stake" class="bet">{{ formatCoins(stake, true) }}</span>
      <span v-else class="net" :class="net > 0 ? 'up' : net < 0 ? 'down' : ''">{{ net ? `${net > 0 ? '+' : '−'}${formatCoins(Math.abs(net), small)}` : seat.sittingOut ? 'sitting out' : seat.roundsPlayed ? 'even' : 'just sat down' }}</span>
    </span>
    <LiveTableStreakMedal v-if="streak >= 2" :streak="streak" :size="small ? 22 : 34" class="medal" />
    <Transition name="lt-bubble">
      <span v-if="bubble" :key="bubble" class="lt-bubble" :class="{ emoji }">{{ bubble }}</span>
    </Transition>
    <span v-if="result" :key="result" class="lt-plate-result" :class="result > 0 ? 'up' : 'down'">{{ result > 0 ? '+' : '−' }}{{ formatCoins(Math.abs(result)) }}</span>
  </div>
</template>
