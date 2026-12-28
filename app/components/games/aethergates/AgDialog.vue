<script setup lang="ts" generic="T extends string">
// A tablet of the temple: marble under a gold rim, with a title or tabs.
import { XIcon } from 'lucide-vue-next'
import { agAsset } from '~/utils/slots/aethergates-art'

defineProps<{ label: string, tabs?: readonly (readonly [T, string])[] }>()
const open = defineModel<boolean>('open', { default: false })
const tab = defineModel<T>('tab')

const art = { '--stone': `url(${agAsset('stone')})`, '--lip': `url(${agAsset('lip')})`, '--well': `url(${agAsset('well')})`, '--button': `url(${agAsset('button')})` }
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
    const [first, last] = [all[0], all.at(-1)]
    const edge = event.shiftKey ? first : last
    if (document.activeElement !== edge && !(event.shiftKey && document.activeElement === panel.value)) return
    event.preventDefault()
    ;(event.shiftKey ? last : first)?.focus()
}
</script>

<template>
  <Teleport to="body">
    <Transition name="agd">
      <div v-if="open" class="agd" :style="art" @click.self="open = false" @keydown.esc="open = false" @keydown.tab="onTab">
        <section ref="panel" class="agd-panel" :class="{ 'is-tall': tabs }" role="dialog" aria-modal="true" :aria-label="label" tabindex="-1">
          <button type="button" class="agd-close" aria-label="Close" @click="open = false"><XIcon class="size-5" /></button>
          <nav v-if="tabs" class="agd-tabs">
            <button v-for="[id, name] in tabs" :key="id" type="button" :class="{ 'is-on': tab === id }" @click="tab = id">{{ name }}</button>
          </nav>
          <h2 v-else>{{ label }}</h2>
          <div class="agd-body"><slot /></div>
        </section>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.agd { position: fixed; inset: 0; z-index: 80; display: grid; place-items: center; padding: 14px; background: rgb(7 10 44 / 0.72); font-family: 'Bricolage Grotesque', system-ui, sans-serif; color: #2a2258; }
.agd-panel { position: relative; display: flex; flex-direction: column; width: min(100%, 700px); max-height: calc(100dvh - 28px); overflow: hidden; border: 3px solid #b8741c; border-radius: 16px; background: linear-gradient(rgb(255 252 246 / 0.86), rgb(250 244 246 / 0.9)), var(--stone) center / 1100px auto; box-shadow: 0 0 0 4px #ffca5e, 0 0 0 7px #a8620f, 0 30px 80px rgb(0 0 30 / 0.6); outline: none; }
.agd-panel::before { content: ''; order: 1; flex: none; height: 15px; background: var(--lip) center / auto 100% repeat-x; box-shadow: 0 3px 7px rgb(50 30 90 / 0.35); }
.agd-panel.is-tall { height: min(740px, calc(100dvh - 28px)); }
.agd-close { position: absolute; top: 6px; right: 6px; z-index: 1; display: grid; width: 46px; height: 46px; place-items: center; background: var(--button) center / 104% no-repeat; color: #1b1650; }
.agd-close:hover { filter: brightness(1.06); }
.agd h2 { padding: 14px 62px 11px 20px; font: 27px/1.2 'Marko One', Georgia, serif; }
.agd-tabs { display: flex; gap: 2px; padding: 8px 56px 0 10px; }
.agd-tabs button { min-height: 48px; padding: 0 14px; font: 17px 'Marko One', Georgia, serif; color: #6e6594; }
.agd-tabs button.is-on { color: #2a2258; box-shadow: inset 0 -5px #e59a1e; }
.agd button:focus-visible { outline: 3px solid #1f56ff; outline-offset: -3px; border-radius: 10px; }
.agd-body { display: grid; order: 2; flex: 1; align-content: start; gap: 16px; overflow-y: auto; padding: 18px 20px 22px; font-size: 15px; font-weight: 500; line-height: 1.5; }
.agd-body :deep(p), .agd-body :deep(li) { text-wrap: pretty; }

.agd-enter-active, .agd-leave-active { transition: opacity 0.18s; }
.agd-enter-active .agd-panel { transition: transform 0.32s cubic-bezier(0.2, 1.3, 0.4, 1); }
.agd-enter-from, .agd-leave-to { opacity: 0; }
.agd-enter-from .agd-panel { transform: translateY(34px) scale(0.97); }
@media (max-width: 480px) {
  .agd-tabs { padding: 6px 50px 0 4px; }
  .agd-tabs button { padding: 0 8px; font-size: 14.5px; }
  .agd-body { padding: 14px 13px 18px; }
}
@media (prefers-reduced-motion: reduce) {
  .agd-enter-active .agd-panel { transition: none; }
}
</style>
