<template>
  <!-- The account menu and the interface language, at the foot of the left column
       on every signed-in screen. In a sidebar it is a row (the account with its
       name, the language at the end); in the narrow rail the two stack. -->
  <div :class="['account-bar', `is-${variant}`]">
    <UserMenu :show-name="variant === 'sidebar'" />
    <LanguageSwitcher variant="app" :placement="variant === 'sidebar' ? 'above-end' : 'beside'" />
  </div>
</template>

<script setup>
import UserMenu from './UserMenu.vue'
import LanguageSwitcher from './LanguageSwitcher.vue'

defineProps({
  variant: { type: String, default: 'sidebar', validator: (v) => ['sidebar', 'rail'].includes(v) },
})
</script>

<style scoped>
.account-bar {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  flex-shrink: 0;
}

/* A sidebar's last row, under a hairline that runs the sidebar's full width (the
   sidebar pads 12px, so the row reaches back out over it). It stays at the foot
   while a long list scrolls behind it. */
.is-sidebar {
  position: sticky;
  bottom: calc(-1 * var(--space-3));
  margin: auto calc(-1 * var(--space-3)) calc(-1 * var(--space-3));
  padding: var(--space-2) var(--space-3);
  background-color: var(--color-surface-container-low);
  border-top: 1px solid var(--color-border);
}

.is-sidebar :deep(.user-menu) {
  flex: 1;
  min-width: 0;
}

/* The rail: the account in the corner, the language above it. */
.is-rail {
  flex-direction: column-reverse;
}

/* On a phone the rail lies along the bottom of the screen: the two side by side
   from the left corner. */
@media (max-width: 640px) {
  .is-rail {
    flex-direction: row;
  }
}
</style>
