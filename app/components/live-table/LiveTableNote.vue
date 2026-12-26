<script setup lang="ts">
import { X } from 'lucide-vue-next'

/** A small paytable card laid on the felt next to the bet it explains. Examples are written "Qh 10s". */
defineProps<{ title: string, note?: string, rows: { label: string, pays: string, example?: string }[] }>()
defineEmits<{ close: [] }>()
const PIPS: Record<string, string> = { s: '♠', c: '♣', h: '♥', d: '♦' }
const cards = (example: string) => example.split(' ').map((card, i) => ({ key: i, text: card.slice(0, -1) + (PIPS[card.slice(-1)] ?? ''), red: /[hd]$/.test(card) }))
</script>

<template>
  <div class="lt-paycard" role="dialog" :aria-label="title">
    <header><h3>{{ title }}</h3><button type="button" aria-label="Close" @click="$emit('close')"><X class="size-4" :stroke-width="3.5" /></button></header>
    <p v-if="note">{{ note }}</p>
    <ul>
      <li v-for="row in rows" :key="row.label">
        <span class="l">{{ row.label }}</span>
        <span v-if="row.example" class="eg"><i v-for="card in cards(row.example)" :key="card.key" :class="{ red: card.red }">{{ card.text }}</i></span>
        <b>{{ row.pays }}</b>
      </li>
    </ul>
  </div>
</template>
