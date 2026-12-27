<script setup lang="ts">
import { ref } from 'vue'
import { LIMITS, type PublishedDesign } from '@certinova/directory-client'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import SectionHeading from '@/components/common/SectionHeading.vue'
import { Button } from '@/components/ui/button/index.ts'
import { formatDate } from '@/lib/format.ts'

/** Designs published for the verify page, with the team limit. */
const props = defineProps<{
  designs: readonly PublishedDesign[] | null
  failure: string | null
  canManage: boolean
  memberName: (userId: string) => string
  remove: (hash: string) => Promise<void>
}>()

const removing = ref<string | null>(null)

function size(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

async function confirmRemove(): Promise<void> {
  if (removing.value) await props.remove(removing.value)
}
</script>

<template>
  <section class="flex flex-col gap-3" aria-labelledby="designs-heading">
    <SectionHeading variant="serif">
      <span id="designs-heading">Published designs</span>
      <template #actions>
        <span v-if="designs" class="text-sm text-muted-foreground" data-testid="design-count">
          {{ designs.length }} of {{ LIMITS.designsPerTeam }}
        </span>
      </template>
    </SectionHeading>
    <p class="text-sm text-ink-soft">
      Designs shown on the verify page with “Show the certificate image”. Deleting one hides the
      image for certificates that use it; they still verify.
    </p>
    <p v-if="failure" class="text-sm text-bad" role="alert">{{ failure }}</p>
    <p v-else-if="!designs" class="text-sm text-muted-foreground" role="status">Loading…</p>
    <p
      v-else-if="designs.length === 0"
      class="rounded-xl border border-dashed p-5 text-sm text-muted-foreground"
    >
      Nothing published yet.
    </p>
    <div v-else class="overflow-x-auto rounded-xl border bg-surface">
      <table class="w-full min-w-[560px] border-collapse text-sm" data-testid="published-designs">
        <thead>
          <tr class="text-left text-xs tracking-wide text-muted-foreground uppercase">
            <th scope="col" class="px-4 py-3 font-semibold">Design hash</th>
            <th scope="col" class="px-4 py-3 font-semibold">Size</th>
            <th scope="col" class="px-4 py-3 font-semibold">Published</th>
            <th scope="col" class="px-4 py-3"><span class="sr-only">Actions</span></th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="design in designs" :key="design.hash" class="border-t border-hairline">
            <td class="px-4 py-3 font-mono text-xs">{{ design.hash }}</td>
            <td class="px-4 py-3">{{ size(design.size) }}</td>
            <td class="px-4 py-3">
              {{ formatDate(new Date(design.createdAt)) }}
              <div class="text-xs text-muted-foreground">by {{ memberName(design.createdBy) }}</div>
            </td>
            <td class="px-4 py-3 text-right">
              <Button
                v-if="canManage"
                variant="ghost"
                size="sm"
                class="text-bad hover:text-bad"
                :aria-label="`Delete design ${design.hash}`"
                @click="removing = design.hash"
              >
                Delete
              </Button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>

  <ConfirmDialog
    :open="removing !== null"
    title="Delete this published design?"
    description="The verify page stops showing this image. Certificates that use it still verify. Copies already cached may live on for a while."
    confirm-label="Delete design"
    :confirm="confirmRemove"
    @update:open="(open) => !open && (removing = null)"
  />
</template>
