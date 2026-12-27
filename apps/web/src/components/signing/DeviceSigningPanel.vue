<script setup lang="ts">
import { computed, ref, useId } from 'vue'
import { KeyRound, MonitorSmartphone } from '@lucide/vue'
import { Badge, type BadgeTone } from '@/components/ui/badge/index.ts'
import { Button } from '@/components/ui/button/index.ts'
import { Input } from '@/components/ui/input/index.ts'
import { LIMITS } from '@certinova/directory-client'
import type { DeviceKeyState } from '@/lib/signing/key-state.ts'
import { directoryMessage } from '@/lib/signing/directory-errors.ts'

/** This device: set up signing, and what its key can do now. */
const props = defineProps<{
  state: DeviceKeyState
  /** Owners and admins, online. */
  canSign: boolean
  defaultLabel: string
  setUp: (label: string) => Promise<void>
  replace: (label: string) => Promise<void>
}>()

const id = useId()
const label = ref(props.defaultLabel)
const pending = ref(false)
const failure = ref<string | null>(null)
const done = ref('')

const summary = computed((): { tone: BadgeTone; badge: string; text: string } => {
  switch (props.state.status) {
    case 'loading':
      return { tone: 'neutral', badge: 'Checking', text: 'Checking this device’s signing key…' }
    case 'unsupported':
      return {
        tone: 'warn',
        badge: 'Not supported',
        text: 'This browser can’t keep a signing key that never leaves it (Ed25519 in Web Crypto). Use a current Chrome, Edge, Firefox or Safari.',
      }
    case 'none':
      return {
        tone: 'neutral',
        badge: 'Not set up',
        text: 'Set up signing to issue verifiable certificates from this browser. The key is made here and never leaves it: there is no export or backup. A new device or a cleared browser sets up again, and certificates already issued stay valid.',
      }
    case 'unknown':
      return {
        tone: 'warn',
        badge: 'Unknown',
        text: 'This device has a key, but the CertiNova directory can’t be reached to check it.',
      }
    case 'unregistered':
      return {
        tone: 'warn',
        badge: 'Not registered',
        text: 'This device has a key that the directory doesn’t know yet. Finish setting up to register it.',
      }
    case 'active':
      return {
        tone: 'good',
        badge: 'Active',
        text: `This device signs as “${props.state.remote.label}”, key ${props.state.local.keyId}.`,
      }
    case 'retired':
      return {
        tone: 'neutral',
        badge: 'Retired',
        text: 'This device’s key was retired. Certificates it signed stay valid. Set up a new key to sign again.',
      }
    case 'compromised':
      return {
        tone: 'bad',
        badge: 'Compromised',
        text: 'This device’s key was marked compromised. Set up a new key to sign again.',
      }
  }
  return { tone: 'neutral', badge: '', text: '' }
})

const action = computed(() => {
  switch (props.state.status) {
    case 'none':
      return { label: 'Set up signing on this device', run: props.setUp, needsLabel: true }
    case 'unregistered':
      return { label: 'Finish setting up', run: props.setUp, needsLabel: true }
    case 'retired':
    case 'compromised':
      return { label: 'Set up a new key', run: props.replace, needsLabel: true }
    default:
      return null
  }
})

async function run(): Promise<void> {
  if (!action.value || pending.value) return
  pending.value = true
  failure.value = null
  done.value = ''
  try {
    await action.value.run(label.value)
    done.value = 'Signing is set up on this device.'
  } catch (error) {
    failure.value = directoryMessage(error)
  } finally {
    pending.value = false
  }
}
</script>

<template>
  <section
    class="flex flex-col gap-4 rounded-2xl border bg-surface p-5"
    aria-labelledby="device-heading"
    data-testid="device-signing"
  >
    <div class="flex items-center gap-3">
      <MonitorSmartphone class="size-5 text-muted-foreground" aria-hidden="true" />
      <h2 id="device-heading" class="flex-1 font-serif text-xl font-medium">This device</h2>
      <Badge :tone="summary.tone">{{ summary.badge }}</Badge>
    </div>
    <p class="text-sm text-ink-soft">{{ summary.text }}</p>
    <form
      v-if="action && canSign"
      class="flex flex-col gap-2 sm:flex-row sm:items-end"
      @submit.prevent="run"
    >
      <div class="flex flex-1 flex-col gap-1.5">
        <label :for="id" class="text-sm font-medium">Name of this device</label>
        <Input
          :id="id"
          v-model="label"
          :maxlength="LIMITS.keyLabelLength"
          autocomplete="off"
          required
        />
      </div>
      <Button type="submit" :disabled="pending || !label.trim()">
        <KeyRound aria-hidden="true" />
        {{ pending ? 'Setting up…' : action.label }}
      </Button>
    </form>
    <p v-else-if="action" class="text-sm text-muted-foreground">
      Only owners and admins set up signing.
    </p>
    <p class="sr-only" role="status">{{ pending ? 'Setting up signing…' : done }}</p>
    <p v-if="failure" class="text-sm text-bad" role="alert">{{ failure }}</p>
  </section>
</template>
