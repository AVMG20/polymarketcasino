<script setup lang="ts">
import { rackChips } from '#shared/tables/chips'
import { formatCoins } from '#shared/money'

/**
 * The chip rack: pick the chip the next tap on a bet spot places. The chips follow the player's bankroll (the top
 * one a step out of reach); chips the bets still open can't cover are off.
 */
const props = defineProps<{ available: number, muted?: boolean }>()
const model = defineModel<number>({ required: true })
const sound = useTableSound()
const bankroll = useBankroll().total
// The bankroll, not `available`: placing chips must not slide the rack.
const values = computed(() => rackChips(bankroll.value))

watch([values, () => props.available], ([list, available]) => {
    if (list.includes(model.value) && model.value <= available) return
    // The biggest chip in the rack at or under both the old pick and what's left.
    const cap = Math.min(model.value, available)
    model.value = [...list].reverse().find(v => v <= cap) ?? list[0]!
}, { immediate: true })

function pick(value: number) {
    model.value = value
    sound.play('chip', 0.5)
}

const rack = ref<HTMLElement | null>(null)
onMounted(() => rack.value?.querySelector('.sel')?.scrollIntoView({ block: 'nearest', inline: 'center' }))
</script>

<template>
  <div ref="rack" class="lt-rack" :class="{ muted }" role="radiogroup" aria-label="Chip">
    <button
      v-for="value in values"
      :key="value"
      type="button"
      role="radio"
      :class="{ sel: model === value }"
      :disabled="value > available"
      :aria-checked="model === value"
      :title="`${formatCoins(value, false)}`"
      @click="pick(value)"
    >
      <LiveTableChip :value="value" />
    </button>
  </div>
</template>
