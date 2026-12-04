<template>
  <!-- The account: the user's initials (with the name beside them where there is
       room) at the foot of the left column. Its menu opens upward from a sidebar
       and to the side of the narrow rail. -->
  <div ref="rootEl" :class="['user-menu', { 'opens-beside': !showName }]">
    <button
      type="button"
      :class="['avatar-btn', { 'with-name': showName }]"
      :aria-expanded="open ? 'true' : 'false'"
      aria-haspopup="menu"
      :aria-label="buttonLabel"
      @click="open = !open"
    >
      <span class="avatar" aria-hidden="true">{{ initials }}</span>
      <span v-if="showName" class="avatar-name" aria-hidden="true">{{ shownName }}</span>
    </button>
    <div v-if="open" class="menu" role="menu">
      <div class="menu-head">
        <div class="menu-name">{{ auth.user?.name || t('chat.menu.account') }}</div>
        <div class="menu-email">{{ auth.user?.email }}</div>
      </div>
      <router-link class="menu-item" role="menuitem" to="/settings" @click="open = false">
        <Settings :size="15" /> {{ t('chat.menu.settings') }}
      </router-link>
      <router-link
        v-if="auth.user?.is_admin"
        class="menu-item"
        role="menuitem"
        to="/admin/ingestion"
        @click="open = false"
      >
        <Shield :size="15" /> {{ t('chat.menu.admin') }}
      </router-link>
      <button type="button" class="menu-item" role="menuitem" @click="logout">
        <LogOut :size="15" /> {{ t('nav.logOut') }}
      </button>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, onBeforeUnmount } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { Settings, Shield, LogOut } from 'lucide-vue-next'
import { auth, doLogout } from '../utils/authStore.js'
import { userInitials } from '../utils/userDisplay.js'

defineProps({
  // The user's name beside the initials (a sidebar has the room, the rail does not).
  showName: { type: Boolean, default: false },
})

const { t, locale } = useI18n()
const open = ref(false)
const rootEl = ref(null)
const initials = computed(() => userInitials(auth.user, locale.value))
const shownName = computed(() => auth.user?.name || auth.user?.email || t('chat.menu.account'))
// The button's name starts with what it shows, so it can be asked for by voice.
const buttonLabel = computed(() => `${shownName.value}, ${t('chat.menu.label')}`)

const router = useRouter()
async function logout() {
  open.value = false
  await doLogout()
  router.push('/')
}

function onDocClick(e) {
  if (open.value && rootEl.value && !rootEl.value.contains(e.target)) open.value = false
}
function onKeydown(e) {
  if (e.key === 'Escape') open.value = false
}
onMounted(() => {
  document.addEventListener('click', onDocClick)
  document.addEventListener('keydown', onKeydown)
})
onBeforeUnmount(() => {
  document.removeEventListener('click', onDocClick)
  document.removeEventListener('keydown', onKeydown)
})
</script>

<style scoped>
.user-menu {
  position: relative;
}

/* The button is a 36px target around the 28px initials; with the name it is a
   row as wide as its place allows. */
.avatar-btn {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  max-width: 100%;
  padding: 3px;
  border: 1px solid transparent;
  border-radius: var(--radius-full);
  background: transparent;
  font-family: var(--font-body);
  cursor: pointer;
  transition: background-color 0.15s;
}

.avatar-btn.with-name {
  width: 100%;
  padding-right: var(--space-3);
}

.avatar-btn:hover,
.avatar-btn[aria-expanded='true'] {
  background-color: var(--color-surface-container);
}

.avatar {
  display: grid;
  place-items: center;
  flex-shrink: 0;
  width: 28px;
  height: 28px;
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius-full);
  background-color: var(--color-surface-container-high);
  color: var(--color-text-secondary);
  font-family: var(--font-display);
  font-size: 11px;
  font-weight: 700;
  transition: color 0.15s;
}

.avatar-btn:hover .avatar,
.avatar-btn[aria-expanded='true'] .avatar {
  color: var(--color-accent);
}

.avatar-name {
  min-width: 0;
  overflow: hidden;
  font-size: 13px;
  font-weight: 600;
  color: var(--color-text);
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* Upward from the bottom-left corner; beside the rail, where the language button
   sits right above. On a phone the rail lies along the bottom, so upward again. */
@media (min-width: 641px) {
  .opens-beside .menu {
    left: calc(100% + 18px);
    bottom: 0;
  }
}

.menu {
  position: absolute;
  left: 0;
  bottom: calc(100% + 6px);
  min-width: 200px;
  padding: var(--space-1);
  background-color: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-lg);
  z-index: 40;
}

.menu-head {
  padding: var(--space-2) var(--space-3);
  border-bottom: 1px solid var(--color-border);
  margin-bottom: var(--space-1);
}

.menu-name {
  font-size: 13px;
  font-weight: 600;
  color: var(--color-text);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.menu-email {
  font-size: 11.5px;
  color: var(--color-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.menu-item {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  width: 100%;
  padding: var(--space-2) var(--space-3);
  border: none;
  background: transparent;
  color: var(--color-text-secondary);
  font-family: var(--font-body);
  font-size: var(--text-sm);
  text-align: left;
  text-decoration: none;
  border-radius: var(--radius-md);
  cursor: pointer;
  transition:
    background-color 0.15s,
    color 0.15s;
}

.menu-item:hover {
  background-color: var(--color-surface-container);
  color: var(--color-text);
}
</style>
