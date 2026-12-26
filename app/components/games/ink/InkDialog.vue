<script setup lang="ts" generic="T extends string">
// The inked dialog of the Trash Panda slots: a drawn plate with a title or tabs.
import { XIcon } from 'lucide-vue-next'

defineProps<{ label: string, tabs?: readonly (readonly [T, string])[], tone?: 'plum' | 'teal' }>()
const open = defineModel<boolean>('open', { default: false })
const tab = defineModel<T>('tab')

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
    <Transition name="id">
      <div v-if="open" class="id" :class="`is-${tone ?? 'plum'}`" @click.self="open = false" @keydown.esc="open = false" @keydown.tab="onTab">
        <section ref="panel" class="id-panel" :class="{ 'is-tall': tabs }" role="dialog" aria-modal="true" :aria-label="label" tabindex="-1">
          <button type="button" class="id-close" aria-label="Close" @click="open = false"><XIcon class="size-5" /></button>
          <nav v-if="tabs" class="id-tabs">
            <button v-for="[id, name] in tabs" :key="id" type="button" :class="{ 'is-on': tab === id }" @click="tab = id">{{ name }}</button>
          </nav>
          <h2 v-else>{{ label }}</h2>
          <div class="id-body"><slot /></div>
        </section>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.id { --ink: #1c1420; --plate: #3a2a3e; --deep: #2a1d30; position: fixed; inset: 0; z-index: 80; display: grid; place-items: center; padding: 14px; background: rgb(13 7 22 / 0.74); font-family: 'Bricolage Grotesque', system-ui, sans-serif; color: #fff1d6; }
.id.is-teal { --plate: #1f4452; --deep: #163340; }
.id-panel { position: relative; display: flex; flex-direction: column; width: min(100%, 680px); max-height: calc(100dvh - 28px); overflow: hidden; border: 6px solid var(--ink); border-radius: 20px; background: var(--plate); box-shadow: 0 0 0 4px #ffc531, 0 0 0 9px var(--ink), 0 30px 80px rgb(0 0 0 / 0.6); outline: none; }
.id-panel.is-tall { height: min(720px, calc(100dvh - 28px)); }
.id-close { position: absolute; top: 5px; right: 5px; z-index: 1; display: grid; width: 44px; height: 44px; place-items: center; border-radius: 12px; color: #fff1d6; }
.id-close:hover { background: rgb(255 241 214 / 0.14); }
.id h2 { padding: 14px 60px 0 20px; font: 27px/1.2 'Lilita One', system-ui, sans-serif; paint-order: stroke; -webkit-text-stroke: 5px var(--ink); }
.id-tabs { display: flex; gap: 4px; padding: 10px 54px 0 12px; border-bottom: 4px solid var(--ink); background: var(--deep); }
.id-tabs button { min-height: 44px; margin-bottom: -4px; padding: 0 14px; border: 4px solid transparent; border-bottom: 0; border-radius: 12px 12px 0 0; font: 17px 'Lilita One', system-ui, sans-serif; color: #cdb6b4; }
.id-tabs button.is-on { border-color: var(--ink); background: var(--plate); color: #ffd257; }
.id button:focus-visible { outline: 3px solid #ffd257; outline-offset: -4px; }
.id-body { display: grid; flex: 1; align-content: start; gap: 14px; overflow-y: auto; padding: 18px 20px 22px; font-size: 15px; line-height: 1.5; }
.id-body :deep(p), .id-body :deep(li) { text-wrap: pretty; }
.id-body :deep(b) { color: #ffd257; }

.id-enter-active, .id-leave-active { transition: opacity 0.18s; }
.id-enter-active .id-panel { transition: transform 0.3s cubic-bezier(0.2, 1.4, 0.4, 1); }
.id-enter-from, .id-leave-to { opacity: 0; }
.id-enter-from .id-panel { transform: translateY(26px) rotate(-1.5deg); }
@media (max-width: 480px) {
  .id-tabs { gap: 2px; padding: 8px 48px 0 6px; }
  .id-tabs button { padding: 0 8px; font-size: 14.5px; }
  .id-body { padding: 14px 12px 18px; }
}
@media (prefers-reduced-motion: reduce) {
  .id-enter-active .id-panel { transition: none; }
}
</style>
