<script setup lang="ts">
import { Lock, Plus } from 'lucide-vue-next'

/** An empty seat on the felt: an invitation while you stand, a quiet mark while you sit, a lock when the game isn't built yet. */
defineProps<{ mode: 'open' | 'taken' | 'locked', big?: boolean }>()
defineEmits<{ sit: [] }>()
</script>

<template>
  <button
    type="button"
    class="lt-sit"
    :class="[mode, { big }]"
    :disabled="mode === 'taken'"
    :title="mode === 'locked' ? 'Build this game to take a seat' : mode === 'open' ? 'Take this seat' : undefined"
    :aria-label="mode === 'taken' ? 'Empty seat' : 'Take this seat'"
    @click="$emit('sit')"
  >
    <Lock v-if="mode === 'locked'" class="size-5" :stroke-width="3" />
    <Plus v-else class="size-6" :stroke-width="3.5" />
    <span v-if="mode === 'open'" class="lbl">SIT</span>
  </button>
</template>
