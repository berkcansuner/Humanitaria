<template>
  <!-- A long list's pager: rows per page, numbered pages with the first and last
       always in reach, and a box to jump straight to a page. -->
  <div class="pager">
    <div class="pager-size" role="group" :aria-label="t('admin.pager.perPage')">
      <span class="pager-label" aria-hidden="true">{{ t('admin.pager.perPage') }}</span>
      <button
        v-for="size in PAGE_SIZES"
        :key="size"
        type="button"
        :class="['pager-num', { current: size === pageSize }]"
        :aria-pressed="size === pageSize ? 'true' : 'false'"
        @click="size !== pageSize && emit('update:pageSize', size)"
      >
        {{ size }}
      </button>
    </div>

    <nav v-if="pageCount > 1" class="pager-pages" :aria-label="t('admin.pager.label')">
      <button
        type="button"
        class="pager-num"
        :disabled="page <= 1"
        :aria-label="t('admin.pager.prev')"
        @click="go(page - 1)"
      >
        <ChevronLeft :size="16" aria-hidden="true" />
      </button>
      <template v-for="(slot, i) in slots" :key="slot === 'gap' ? `gap-${i}` : slot">
        <span v-if="slot === 'gap'" class="pager-gap" aria-hidden="true">
          <Ellipsis :size="14" />
        </span>
        <button
          v-else
          type="button"
          :class="['pager-num', { current: slot === page }]"
          :aria-current="slot === page ? 'page' : undefined"
          :aria-label="t('admin.pager.pageN', { n: slot })"
          @click="go(slot)"
        >
          {{ slot }}
        </button>
      </template>
      <button
        type="button"
        class="pager-num"
        :disabled="page >= pageCount"
        :aria-label="t('admin.pager.next')"
        @click="go(page + 1)"
      >
        <ChevronRight :size="16" aria-hidden="true" />
      </button>
    </nav>

    <!-- Only where the numbers leave pages out: with seven or fewer every page
         is already a button. -->
    <label v-if="pageCount > 7" class="pager-jump">
      <span>{{ t('admin.pager.goTo') }}</span>
      <input v-model="jump" type="text" inputmode="numeric" autocomplete="off" @change="onJump" />
    </label>
  </div>
</template>

<script setup>
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { ChevronLeft, ChevronRight, Ellipsis } from 'lucide-vue-next'
import { PAGE_SIZES, pageWindow, clampPage } from '../utils/pageWindow.js'

const props = defineProps({
  page: { type: Number, required: true },
  pageCount: { type: Number, required: true },
  pageSize: { type: Number, required: true },
})
const emit = defineEmits(['update:page', 'update:pageSize'])

const { t } = useI18n()

const slots = computed(() => pageWindow(props.page, props.pageCount))
const jump = ref('')

function go(page) {
  if (page !== props.page && page >= 1 && page <= props.pageCount) emit('update:page', page)
}

// Enter (or leaving the box) goes to the typed page. A number past either end
// goes to that end, and the box empties for the next jump.
function onJump() {
  const page = clampPage(jump.value, props.pageCount)
  jump.value = ''
  if (page !== null) go(page)
}
</script>

<style scoped>
.pager {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-3) var(--space-5);
  margin-top: var(--space-4);
}

.pager-size,
.pager-pages {
  display: flex;
  align-items: center;
  gap: 2px;
}

/* Rows per page on the left, the pages and the jump box on the right. */
.pager-size {
  margin-right: auto;
}

.pager-label,
.pager-jump {
  font-size: var(--text-sm);
  color: var(--color-text-secondary);
}

.pager-label {
  margin-right: var(--space-2);
}

/* Figures in Geist Mono, as in the tables. 40px holds three digits, so the row
   keeps its width from page to page and Next stays under the pointer. */
.pager-num {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 40px;
  height: 32px;
  padding: 0 6px;
  font-family: var(--font-mono);
  font-size: 13px;
  font-variant-numeric: tabular-nums;
  color: var(--color-text-secondary);
  background: transparent;
  border: none;
  border-radius: var(--radius-full);
  cursor: pointer;
  transition:
    background-color 0.15s,
    color 0.15s;
}

.pager-num:hover:not(:disabled) {
  color: var(--color-text);
  background-color: var(--color-surface-container);
}

/* The open page and the chosen size: Teal Mist under Brand Teal, as the tabs. */
.pager-num.current {
  color: var(--color-accent);
  font-weight: 600;
  background-color: var(--color-accent-soft);
}

.pager-num:disabled {
  opacity: 0.4;
  cursor: default;
}

.pager-gap {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 40px;
  color: var(--color-muted);
}

.pager-jump {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  white-space: nowrap;
}

.pager-jump input {
  width: 64px;
  height: 32px;
  padding: 0 var(--space-2);
  font-family: var(--font-mono);
  font-size: 13px;
  font-variant-numeric: tabular-nums;
  text-align: center;
  color: var(--color-text);
  background-color: var(--color-bg);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
}

/* On a phone the pages come first on a row of their own, nine 32px slots across,
   and the sizes and the jump box share the row under it. */
@media (max-width: 640px) {
  .pager {
    gap: var(--space-3);
  }
  .pager-pages {
    order: -1;
    width: 100%;
    justify-content: center;
  }
  .pager-num,
  .pager-gap {
    min-width: 32px;
    height: 36px;
    padding: 0 4px;
  }
  .pager-jump input {
    width: 56px;
    height: 36px;
  }
}
</style>
