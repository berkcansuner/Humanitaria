<template>
  <!-- The body of a screen with no sidebar of its own (Settings, Admin): a narrow
       rail holding the account bar in the bottom-left corner, as the sidebars of
       Chat and Reports do, and the screen's content scrolling beside it. -->
  <div class="rail-layout">
    <aside class="rail">
      <AccountBar variant="rail" />
    </aside>
    <div class="rail-content">
      <slot />
    </div>
  </div>
</template>

<script setup>
import AccountBar from './AccountBar.vue'
</script>

<style scoped>
.rail-layout {
  flex: 1;
  min-height: 0;
  display: flex;
}

.rail {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: flex-end;
  width: 64px;
  flex-shrink: 0;
  padding: var(--space-3) 0;
  background-color: var(--color-surface-container-low);
  border-right: 1px solid var(--color-border);
}

/* The gutter is kept whether or not the content scrolls, so a short screen and a
   long one (Admin's tabs) centre their content on the same line. */
.rail-content {
  flex: 1;
  min-width: 0;
  overflow-y: auto;
  scrollbar-gutter: stable;
}

/* On a phone the rail is a strip along the bottom, under the content. */
@media (max-width: 640px) {
  .rail-layout {
    flex-direction: column-reverse;
  }
  .rail {
    flex-direction: row;
    justify-content: flex-start;
    width: 100%;
    padding: var(--space-2) var(--space-3);
    border-right: none;
    border-top: 1px solid var(--color-border);
  }
}
</style>
