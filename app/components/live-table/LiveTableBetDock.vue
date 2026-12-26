<script setup lang="ts">
import { Undo2, X } from 'lucide-vue-next'
import { formatCoins } from '#shared/money'

/**
 * Betting, the same under every table: the chip rack, your total with half, double, undo and clear, and one big
 * button that does the obvious thing: bet the last round again, or deal.
 */
const props = withDefaults(defineProps<{
    /** What lies on the layout. */
    total: number
    /** The last round's bet, for the button. */
    last: number
    available: number
    /** The layout takes chips now. */
    open: boolean
    canUndo?: boolean
    canDeal?: boolean
    voted?: boolean
    votes?: string
}>(), { canUndo: false, canDeal: false, voted: false, votes: '' })
const chip = defineModel<number>({ required: true })
defineEmits<{ repeat: [], scale: [factor: 0.5 | 2], undo: [], clear: [], deal: [] }>()
const canScale = computed(() => props.open && (props.total > 0 || props.last > 0))
</script>

<template>
  <div class="lt-betdock">
    <LiveTableRack v-model="chip" :available="available" :muted="!open" />
    <div class="lt-tools">
      <button type="button" title="Halve every bet" :disabled="!canScale" @click="$emit('scale', 0.5)">½</button>
      <button type="button" title="Double every bet" :disabled="!canScale" @click="$emit('scale', 2)">2×</button>
      <button type="button" title="Take back the last chip" aria-label="Undo" :disabled="!open || !canUndo" @click="$emit('undo')"><Undo2 class="size-5" :stroke-width="2.75" /></button>
      <button type="button" class="clear" title="Clear every bet" aria-label="Clear" :disabled="!open || !canUndo" @click="$emit('clear')"><X class="size-5" :stroke-width="3" /></button>
    </div>
    <button v-if="!total && last > 0" type="button" class="lb-tile lb-tile-yellow lt-go" :disabled="!open" @click="$emit('repeat')">
      REBET<small>{{ formatCoins(last) }}</small>
    </button>
    <button v-else type="button" class="lb-tile lb-tile-green lt-go" :disabled="!open || !canDeal || voted" @click="$emit('deal')">
      {{ voted ? 'READY' : 'DEAL' }}<small>{{ votes || (total ? formatCoins(total) : 'place a bet') }}</small>
    </button>
  </div>
</template>
