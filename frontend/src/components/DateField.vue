<template>
  <!-- A day typed and shown as day.month.year in every browser (a native date input
       follows the browser's locale: "08/25/2026" in US English). The calendar button
       opens a month to pick the day from. -->
  <span ref="field" :class="['date-field', { invalid, disabled }]">
    <input
      :id="id"
      v-model="text"
      class="date-text"
      type="text"
      inputmode="numeric"
      autocomplete="off"
      :placeholder="t('dateField.placeholder')"
      :disabled="disabled"
      :aria-invalid="invalid ? 'true' : undefined"
      @blur="commit"
      @keydown.enter="commit"
    />
    <button
      ref="pickButton"
      type="button"
      class="date-pick"
      :disabled="disabled"
      :aria-label="t('dateField.choose')"
      aria-haspopup="dialog"
      :aria-expanded="open ? 'true' : 'false'"
      @click="toggle"
    >
      <CalendarDays :size="16" aria-hidden="true" />
    </button>
    <CalendarPopover
      v-if="open"
      :class="['date-calendar', { above: place.above, 'to-right': place.toRight }]"
      :model-value="modelValue"
      :min="min"
      :max="max"
      @select="onSelect"
      @close="close"
    />
  </span>
</template>

<script setup>
import { nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { CalendarDays } from 'lucide-vue-next'
import CalendarPopover from './CalendarPopover.vue'
import { isoDate, parseDayMonthYear } from '../utils/isoDate.js'

const props = defineProps({
  modelValue: { type: String, default: '' }, // YYYY-MM-DD, or '' for none
  min: { type: String, default: '' },
  max: { type: String, default: '' },
  disabled: { type: Boolean, default: false },
  id: { type: String, default: undefined },
})
const emit = defineEmits(['update:modelValue'])
const { t } = useI18n()

const shown = (iso) => (iso ? isoDate(iso) : '')
const text = ref(shown(props.modelValue))
const invalid = ref(false)
const field = ref(null)
const pickButton = ref(null)
const open = ref(false)
// Where the calendar opens: under the field from its left edge, unless that would
// run off the window, then above it or from its right edge.
const place = ref({ above: false, toRight: false })
const CALENDAR = { width: 280, height: 320, gap: 6 }

watch(
  () => props.modelValue,
  (iso) => {
    text.value = shown(iso)
    invalid.value = false
  },
)

// A typed day outside [min, max] moves to the nearest bound; text that is not a day
// stays, marked invalid, and the value keeps its last good day.
function commit() {
  const raw = text.value.trim()
  if (!raw) {
    text.value = shown(props.modelValue)
    invalid.value = false
    return
  }
  let iso = parseDayMonthYear(raw)
  if (!iso) {
    invalid.value = true
    return
  }
  if (props.min && iso < props.min) iso = props.min
  if (props.max && iso > props.max) iso = props.max
  invalid.value = false
  text.value = shown(iso)
  if (iso !== props.modelValue) emit('update:modelValue', iso)
}

function toggle() {
  if (open.value) {
    open.value = false
    return
  }
  const box = field.value.getBoundingClientRect()
  const room = CALENDAR.height + CALENDAR.gap
  place.value = {
    above: box.bottom + room > window.innerHeight && box.top - room > 0,
    toRight: box.left + CALENDAR.width > window.innerWidth - 8 && box.right - CALENDAR.width > 8,
  }
  open.value = true
}

// Closing by choice (a day, Escape) hands the keyboard back to the calendar button.
function close() {
  open.value = false
  nextTick(() => pickButton.value?.focus())
}

function onSelect(iso) {
  if (iso !== props.modelValue) emit('update:modelValue', iso)
  close()
}

// A press anywhere outside the field closes the calendar and leaves focus where
// the press put it.
function onOutsidePress(e) {
  if (field.value && !field.value.contains(e.target)) open.value = false
}
watch(open, (isOpen) => {
  if (isOpen) document.addEventListener('pointerdown', onOutsidePress, true)
  else document.removeEventListener('pointerdown', onOutsidePress, true)
})
onBeforeUnmount(() => document.removeEventListener('pointerdown', onOutsidePress, true))
// A field that goes disabled (a report starts generating) drops its calendar.
watch(
  () => props.disabled,
  (off) => {
    if (off) open.value = false
  },
)
</script>

<style scoped>
.date-field {
  position: relative;
  display: flex;
  align-items: center;
  min-height: 40px;
  background-color: var(--color-surface);
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius-lg);
  transition:
    border-color 0.15s,
    box-shadow 0.15s;
}
.date-field:focus-within {
  border-color: var(--color-accent);
  box-shadow: var(--focus-ring);
}
.date-field.invalid {
  border-color: var(--color-error);
}
.date-text {
  flex: 1;
  min-width: 0;
  padding: 8px 0 8px 12px;
  font-family: var(--font-mono);
  font-size: var(--text-sm);
  font-variant-numeric: tabular-nums;
  color: var(--color-text);
  background: transparent;
  border: none;
  outline: none;
}
.date-text::placeholder {
  color: var(--color-muted);
}
.date-pick {
  flex-shrink: 0;
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  margin-right: 2px;
  color: var(--color-text-secondary);
  background: transparent;
  border: none;
  border-radius: var(--radius-md);
  cursor: pointer;
  transition:
    color 0.15s,
    background-color 0.15s;
}
.date-pick:hover:not(:disabled) {
  color: var(--color-accent);
  background-color: var(--color-surface-container);
}
.date-pick:focus-visible {
  outline: 2px solid var(--color-accent);
  outline-offset: -2px;
}
.disabled .date-text,
.date-pick:disabled {
  color: var(--color-muted);
  cursor: not-allowed;
}
/* The calendar hangs 6px under the field from its left edge; `above` and
   `to-right` (set when it opens) turn it where the window has no room. */
.date-calendar {
  top: calc(100% + 6px);
  left: -1px;
}
.date-calendar.above {
  top: auto;
  bottom: calc(100% + 6px);
  --cal-from: 4px;
}
.date-calendar.to-right {
  left: auto;
  right: -1px;
}
</style>
