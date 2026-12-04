<template>
  <!-- One month to pick a day from. A dialog that keeps the keyboard inside it:
       arrows move by day and week, Page Up/Down by month, Escape closes. The click
       guard keeps a click on its padding from reaching a <label> around the field. -->
  <div
    ref="root"
    class="cal"
    role="dialog"
    :aria-label="t('dateField.choose')"
    @keydown="onKeydown"
    @click.prevent
  >
    <div class="cal-head">
      <span class="cal-title" aria-live="polite">{{ title }}</span>
      <button
        type="button"
        class="cal-nav"
        :disabled="!canPrev"
        :aria-label="t('dateField.prevMonth')"
        @click="stepMonth(-1)"
      >
        <ChevronLeft :size="16" aria-hidden="true" />
      </button>
      <button
        type="button"
        class="cal-nav"
        :disabled="!canNext"
        :aria-label="t('dateField.nextMonth')"
        @click="stepMonth(1)"
      >
        <ChevronRight :size="16" aria-hidden="true" />
      </button>
    </div>
    <table class="cal-grid" role="grid" :aria-label="title">
      <thead>
        <tr>
          <th v-for="w in weekdays" :key="w.long" scope="col" :abbr="w.long">{{ w.short }}</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="(week, i) in weeks" :key="i">
          <td v-for="(day, j) in week" :key="j">
            <button
              v-if="day"
              type="button"
              :class="['cal-day', { selected: day === modelValue, today: day === today }]"
              :data-day="day"
              :tabindex="day === cursor ? 0 : -1"
              :disabled="outOfBounds(day)"
              :aria-label="dayLabel(day)"
              :aria-pressed="day === modelValue ? 'true' : 'false'"
              :aria-current="day === today ? 'date' : undefined"
              @click="emit('select', day)"
            >
              {{ Number(day.slice(8)) }}
            </button>
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>

<script setup>
import { computed, nextTick, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { ChevronLeft, ChevronRight } from 'lucide-vue-next'
import {
  addDays,
  addMonths,
  clampDay,
  monthEnd,
  monthGrid,
  monthStart,
  weekdayIndex,
} from '../utils/calendarMonth.js'
import { localIsoDay } from '../utils/reportDateBounds.js'

const props = defineProps({
  modelValue: { type: String, default: '' }, // the chosen day, YYYY-MM-DD, or ''
  min: { type: String, default: '' },
  max: { type: String, default: '' },
})
const emit = defineEmits(['select', 'close'])
const { t, locale } = useI18n()

const root = ref(null)
const today = localIsoDay(new Date())
// The day the keyboard is on. Its month is the month shown.
const cursor = ref(clampDay(props.modelValue || today, props.min, props.max))
const weeks = computed(() => monthGrid(cursor.value))

// Month and weekday names in the interface language; "en" alone would name days
// the US way ("December 4").
const format = (options) =>
  new Intl.DateTimeFormat(locale.value === 'en' ? 'en-GB' : locale.value, {
    timeZone: 'UTC',
    ...options,
  })
const asDate = (iso) => new Date(`${iso}T00:00:00Z`)
const title = computed(() =>
  format({ month: 'long', year: 'numeric' }).format(asDate(cursor.value)),
)
const weekdays = computed(() =>
  Array.from({ length: 7 }, (_, i) => {
    const day = new Date(Date.UTC(2024, 0, 1 + i)) // 1 January 2024 was a Monday
    return {
      short: format({ weekday: 'short' }).format(day),
      long: format({ weekday: 'long' }).format(day),
    }
  }),
)
// What a screen reader says for a day button: the whole date, in words.
const dayLabel = (iso) => format({ dateStyle: 'full' }).format(asDate(iso))

const outOfBounds = (iso) =>
  Boolean((props.min && iso < props.min) || (props.max && iso > props.max))
const canPrev = computed(() => !props.min || addDays(monthStart(cursor.value), -1) >= props.min)
const canNext = computed(() => !props.max || addDays(monthEnd(cursor.value), 1) <= props.max)

function focusCursor() {
  root.value?.querySelector(`[data-day="${cursor.value}"]`)?.focus()
}

function moveTo(day) {
  cursor.value = clampDay(day, props.min, props.max)
  nextTick(focusCursor)
}

// The arrows in the header: focus stays on the arrow, unless the step disabled it.
function stepMonth(n) {
  cursor.value = clampDay(addMonths(cursor.value, n), props.min, props.max)
  nextTick(() => {
    const active = document.activeElement
    if (!root.value?.contains(active) || active.disabled) focusCursor()
  })
}

const DAY_STEPS = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }

function onKeydown(e) {
  if (e.key === 'Escape') {
    e.preventDefault()
    e.stopPropagation()
    emit('close')
    return
  }
  if (e.key === 'Tab') {
    // Tab goes round the two arrows and the day the keyboard is on.
    const stops = [...root.value.querySelectorAll('button:not(:disabled)')].filter(
      (b) => b.tabIndex === 0,
    )
    const at = stops.indexOf(document.activeElement)
    const next = stops[(at + (e.shiftKey ? -1 : 1) + stops.length) % stops.length]
    e.preventDefault()
    if (next) next.focus()
    return
  }
  if (!e.target.closest('.cal-day')) return
  const day = cursor.value
  if (e.key in DAY_STEPS) moveTo(addDays(day, DAY_STEPS[e.key]))
  else if (e.key === 'Home') moveTo(addDays(day, -weekdayIndex(day)))
  else if (e.key === 'End') moveTo(addDays(day, 6 - weekdayIndex(day)))
  else if (e.key === 'PageUp') moveTo(addMonths(day, -1))
  else if (e.key === 'PageDown') moveTo(addMonths(day, 1))
  else return
  e.preventDefault()
}

onMounted(focusCursor)
</script>

<style scoped>
/* A popover: one of the few things that float, so it carries the shadow. */
.cal {
  position: absolute;
  z-index: 30;
  width: 280px;
  padding: var(--space-3) 14px 14px;
  background-color: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: 12px;
  box-shadow: var(--shadow-lg);
  cursor: default;
  animation: cal-in 0.16s cubic-bezier(0.16, 1, 0.3, 1);
}

@keyframes cal-in {
  from {
    opacity: 0;
    transform: translateY(var(--cal-from, -4px));
  }
}

@media (prefers-reduced-motion: reduce) {
  .cal {
    animation: none;
  }
}

.cal-head {
  display: flex;
  align-items: center;
  gap: 2px;
  margin-bottom: var(--space-2);
}

.cal-title {
  flex: 1;
  padding-left: 8px;
  font-family: var(--font-body);
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--color-text);
}

.cal-nav {
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  color: var(--color-text-secondary);
  background: transparent;
  border: none;
  border-radius: var(--radius-full);
  cursor: pointer;
  transition:
    color 0.15s,
    background-color 0.15s;
}

.cal-nav:hover:not(:disabled) {
  color: var(--color-text);
  background-color: var(--color-surface-container);
}

.cal-nav:disabled {
  opacity: 0.35;
  cursor: default;
}

.cal-grid {
  width: 100%;
  border-collapse: collapse;
  table-layout: fixed;
}

.cal-grid th {
  height: 28px;
  padding: 0;
  font-family: var(--font-body);
  font-size: var(--text-xs);
  font-weight: 500;
  color: var(--color-muted);
  text-align: center;
}

.cal-grid td {
  height: 36px;
  padding: 0;
  text-align: center;
}

/* Day numbers are figures: Geist Mono, tabular. */
.cal-day {
  width: 34px;
  height: 34px;
  padding: 0;
  font-family: var(--font-mono);
  font-size: 13px;
  font-variant-numeric: tabular-nums;
  color: var(--color-text);
  background: transparent;
  border: 1px solid transparent;
  border-radius: var(--radius-full);
  cursor: pointer;
  transition:
    color 0.12s,
    background-color 0.12s;
}

.cal-day:hover:not(:disabled):not(.selected) {
  background-color: var(--color-surface-container);
}

/* Today: a hairline ring and teal figures. The chosen day: solid teal. */
.cal-day.today {
  font-weight: 600;
  color: var(--color-accent);
  border-color: var(--color-border-strong);
}

.cal-day.selected {
  font-weight: 600;
  color: var(--color-on-accent);
  background-color: var(--color-accent-container);
  border-color: var(--color-accent-container);
}

.cal-day:disabled {
  color: var(--color-muted);
  opacity: 0.45;
  cursor: default;
}
</style>
