<script setup lang="ts">
import { computed } from 'vue'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog/index.ts'
import { injectLeaveGuard } from '@/composables/useLeaveGuard.ts'

const guard = injectLeaveGuard()
const prompt = guard.prompt

const copy = computed(() => {
  switch (prompt.value?.blocker.kind) {
    case 'batch':
      return {
        title: 'Stop issuing and leave?',
        body: 'Leaving cancels this batch. Nothing is issued or counted until a batch finishes.',
        stay: 'Keep issuing',
        leave: 'Cancel batch and leave',
        variant: 'destructive' as const,
      }
    case 'problems':
      // The detail is the whole sentence ("Your edits are saved. 2 rows still have no course…").
      return {
        title: 'Leave this list?',
        body: '',
        stay: 'Keep fixing',
        leave: 'Leave',
        variant: 'default' as const,
      }
    default:
      return {
        title: 'Leave this step?',
        body: 'You have unsaved changes. If you leave now, they will be lost.',
        stay: 'Keep editing',
        leave: 'Leave',
        variant: 'default' as const,
      }
  }
})

// The dialog is controlled by the prompt; each way out answers it explicitly.
</script>

<template>
  <AlertDialog :open="prompt !== null">
    <AlertDialogContent @escape-key-down="guard.answer(false)">
      <AlertDialogHeader>
        <AlertDialogTitle>{{ copy.title }}</AlertDialogTitle>
        <AlertDialogDescription>
          <template v-if="prompt?.blocker.detail">{{ prompt.blocker.detail }} </template>
          {{ copy.body }}
        </AlertDialogDescription>
      </AlertDialogHeader>
      <AlertDialogFooter>
        <AlertDialogCancel @click="guard.answer(false)">{{ copy.stay }}</AlertDialogCancel>
        <AlertDialogAction :variant="copy.variant" @click="guard.answer(true)">
          {{ copy.leave }}
        </AlertDialogAction>
      </AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>
</template>
