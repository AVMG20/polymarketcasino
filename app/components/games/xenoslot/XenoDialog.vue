<script setup lang="ts" generic="T extends string">
// The game's dialog: a steel frame round purple enamel, with a title or tabs.
import { XIcon } from 'lucide-vue-next'
import { xenoAsset } from '~/utils/slots/xenoslot-art'

defineProps<{ label: string, tabs?: readonly (readonly [T, string])[] }>()
const open = defineModel<boolean>('open', { default: false })
const tab = defineModel<T>('tab')
const knob = { '--knob': `url(${xenoAsset('knob')})` }

const panel = ref<HTMLElement>()
let back: HTMLElement | null = null
watch(open, async (is) => {
    if (!is) return back?.focus()
    back = document.activeElement as HTMLElement | null
    await nextTick()
    panel.value?.focus()
})
function onTab(event: KeyboardEvent) {
    const all = [...panel.value?.querySelectorAll<HTMLElement>('button:not(:disabled)') ?? []]
    const edge = event.shiftKey ? all[0] : all.at(-1)
    if (document.activeElement !== edge && !(event.shiftKey && document.activeElement === panel.value)) return
    event.preventDefault()
    ;(event.shiftKey ? all.at(-1) : all[0])?.focus()
}
</script>

<template>
  <Teleport to="body">
    <Transition name="xd">
      <div v-if="open" class="xd" :style="knob" @click.self="open = false" @keydown.esc="open = false" @keydown.tab="onTab">
        <section ref="panel" class="xd-panel" :class="{ 'is-tall': tabs }" role="dialog" aria-modal="true" :aria-label="label" tabindex="-1">
          <button type="button" class="xd-close" aria-label="Close" @click="open = false"><XIcon class="size-5" /></button>
          <nav v-if="tabs" class="xd-tabs">
            <button v-for="[id, name] in tabs" :key="id" type="button" :class="{ 'is-on': tab === id }" @click="tab = id">{{ name }}</button>
          </nav>
          <h2 v-else>{{ label }}</h2>
          <div class="xd-body"><slot /></div>
        </section>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.xd { --ink: #1f0b35; --cream: #fff1d2; --loud: 'Bangers', 'Arial Black', sans-serif; position: fixed; inset: 0; z-index: 80; display: grid; place-items: center; padding: 16px; background: rgb(14 4 32 / 0.76); font-family: 'Bricolage Grotesque', system-ui, sans-serif; color: var(--cream); }
.xd-panel { position: relative; display: flex; flex-direction: column; width: min(100%, 700px); max-height: calc(100dvh - 32px); overflow: hidden; border-radius: 22px; background: radial-gradient(110% 70% at 50% 0, #56298e, #34175a 60%, #2b1149); box-shadow: 0 0 0 4px var(--ink), 0 0 0 10px #aab3ca, 0 0 0 13px var(--ink), 0 30px 80px rgb(0 0 0 / 0.6); outline: none; }
.xd-panel.is-tall { height: min(740px, calc(100dvh - 32px)); }
.xd-close { position: absolute; top: 7px; right: 8px; z-index: 1; display: grid; width: 46px; height: 46px; place-items: center; background: var(--knob) center / 100% 100%; color: var(--cream); }
.xd-close:hover { filter: brightness(1.15); }
.xd h2 { padding: 16px 66px 2px 22px; font: 34px/1.1 var(--loud); letter-spacing: 0.03em; color: #ffe45a; paint-order: stroke; -webkit-text-stroke: 6px var(--ink); }
.xd-tabs { display: flex; gap: 6px; padding: 12px 62px 0 14px; border-bottom: 4px solid var(--ink); background: rgb(31 11 53 / 0.55); }
.xd-tabs button { min-height: 46px; margin-bottom: -4px; padding: 0 18px; border: 4px solid transparent; border-bottom: 0; border-radius: 14px 14px 0 0; font: 21px var(--loud); letter-spacing: 0.03em; color: #c9b3e0; }
.xd-tabs button:hover { color: var(--cream); }
.xd-tabs button.is-on { border-color: var(--ink); background: #4d2580; color: #8dff3c; }
.xd button:focus-visible { outline: 3px solid #ffe45a; outline-offset: -4px; }
.xd-close:focus-visible { border-radius: 50%; }
.xd-body { display: grid; flex: 1; align-content: start; gap: 16px; overflow-y: auto; padding: 18px 22px 24px; font-size: 15.5px; line-height: 1.5; }
.xd-body :deep(p), .xd-body :deep(li) { text-wrap: pretty; }
.xd-body :deep(b) { color: #ffe45a; }

.xd-enter-active, .xd-leave-active { transition: opacity 0.18s; }
.xd-enter-active .xd-panel { transition: transform 0.34s cubic-bezier(0.2, 1.4, 0.4, 1); }
.xd-enter-from, .xd-leave-to { opacity: 0; }
.xd-enter-from .xd-panel { transform: translateY(-46px) scale(0.94); }
@media (max-width: 480px) {
  .xd-tabs { gap: 2px; padding: 10px 56px 0 8px; }
  .xd-tabs button { padding: 0 11px; font-size: 18px; }
  .xd-body { padding: 14px 14px 20px; font-size: 15px; }
}
@media (prefers-reduced-motion: reduce) {
  .xd-enter-active .xd-panel { transition: none; }
}
</style>
