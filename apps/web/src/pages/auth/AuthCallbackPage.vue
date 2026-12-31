<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import AuthCard from '@/components/auth/AuthCard.vue'
import { Button } from '@/components/ui/button/index.ts'
import { requireAccounts } from '@/composables/accounts/useAccounts.ts'
import { LINK_USED, callbackErrorMessage } from '@/lib/accounts/callback-errors.ts'
import { safeNext } from '@/lib/accounts/redirect.ts'

/**
 * `/auth/callback`: email links and Google return here. Supabase finishes the PKCE exchange
 * while it starts; then the person goes back to where they were.
 */
const context = requireAccounts()
const route = useRoute()
const router = useRouter()
const failure = ref<string | null>(null)

function errorFromUrl(): string | null {
  const query = {
    get: (name: string) => {
      const value = route.query[name]
      return typeof value === 'string' ? value : null
    },
  }
  const hash = new URLSearchParams(route.hash.replace(/^#/, ''))
  return callbackErrorMessage(query, hash)
}

onMounted(async () => {
  const fromUrl = errorFromUrl()
  await context.start().catch(() => undefined)
  if (context.user.value) {
    await router.replace(safeNext(route.query['next']))
    return
  }
  failure.value = fromUrl ?? LINK_USED
})
</script>

<template>
  <AuthCard v-if="failure" title="That didn’t work">
    <p class="text-sm" role="alert">{{ failure }}</p>
    <Button as-child class="self-start"><RouterLink to="/sign-in">Sign in</RouterLink></Button>
  </AuthCard>
  <AuthCard v-else title="Signing you in">
    <p class="text-sm text-muted-foreground" role="status">One moment…</p>
  </AuthCard>
</template>
