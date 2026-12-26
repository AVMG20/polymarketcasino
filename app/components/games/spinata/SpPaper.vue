<script setup lang="ts">
import { XIcon } from 'lucide-vue-next'

/** Spiñata's dialog: a sheet of paper on the cardboard. */
defineProps<{ title: string, width?: number, tall?: boolean }>()
const open = defineModel<boolean>('open', { required: true })

const panel = ref<HTMLElement>()
const titleId = useId()
let back: HTMLElement | null = null
watch(open, async (value) => {
    if (value) {
        back = document.activeElement as HTMLElement | null
        await nextTick()
        panel.value?.focus()
    } else back?.focus?.()
})
</script>

<template>
  <Teleport to="body">
    <Transition name="spp">
      <div v-if="open" class="spp-scrim" @click.self="open = false" @keydown.esc.stop.prevent="open = false">
        <section ref="panel" class="spp" :class="{ 'is-tall': tall }" :style="{ width: `min(100%, ${width ?? 620}px)` }" role="dialog" data-state="open" aria-modal="true" :aria-labelledby="titleId" tabindex="-1">
          <header class="spp-head">
            <h2 :id="titleId">{{ title }}</h2>
            <button type="button" aria-label="Close" @click="open = false"><XIcon class="size-5" /></button>
          </header>
          <slot />
        </section>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.spp-scrim { position: fixed; inset: 0; z-index: 80; display: grid; place-items: center; padding: 12px; background: rgb(40 12 48 / 0.62); }
.spp { display: flex; max-height: calc(100dvh - 24px); flex-direction: column; overflow: hidden; border: 18px solid transparent; border-image: url('/slots/spinata/board.webp') 44 fill / 26px stretch; color: #43152f; font-family: 'Bricolage Grotesque', system-ui, sans-serif; filter: drop-shadow(0 20px 30px rgb(30 5 40 / 0.5)); outline: none; }
.spp.is-tall { height: min(760px, calc(100dvh - 24px)); }
.spp-head { display: flex; align-items: center; justify-content: space-between; padding: 6px 4px 8px; }
.spp-head h2 { font-family: 'Lilita One', 'Arial Black', sans-serif; font-size: 26px; font-weight: 400; line-height: 1.1; }
.spp-head button { display: grid; width: 44px; height: 44px; margin: -6px -8px -6px 0; place-items: center; border-radius: 50%; }
.spp-head button:hover { background: rgb(90 40 10 / 0.14); }
.spp-head button:focus-visible { outline: 3px solid #c40f52; }

.spp-enter-active, .spp-leave-active { transition: opacity 0.18s; }
.spp-enter-active .spp { transition: transform 0.34s cubic-bezier(0.2, 1.4, 0.4, 1); }
.spp-enter-from, .spp-leave-to { opacity: 0; }
.spp-enter-from .spp { transform: translateY(-40px) rotate(-1.5deg); }
@media (prefers-reduced-motion: reduce) { .spp-enter-active .spp { transition: none; } }
</style>
