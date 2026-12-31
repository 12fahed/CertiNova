<script setup lang="ts">
import { ref, watch } from 'vue'
import { Button } from '@/components/ui/button/index.ts'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog/index.ts'
import type { OutputFormat, PngScale } from '@/lib/generate/index.ts'
import { useOptionalCapabilities } from '@/composables/useCapabilities.ts'
import { outputFormat, type FormatType } from '@/lib/issue/options.ts'
import FormatPicker from './FormatPicker.vue'

/** Download again: the format is picked again; rows, records and photos come from the batch. */
const props = defineProps<{ verifiable: boolean }>()
const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{ confirm: [format: OutputFormat] }>()

const capabilities = useOptionalCapabilities()
const format = ref<FormatType>('pdf-zip')
const scale = ref<PngScale>(2)
const folder = ref(capabilities?.value.exportToFolder ?? false)
watch(open, (isOpen) => {
  if (isOpen) format.value = 'pdf-zip'
})
</script>

<template>
  <Dialog v-model:open="open">
    <DialogContent>
      <form
        class="flex flex-col gap-4"
        @submit.prevent="emit('confirm', outputFormat(format, scale, folder))"
      >
        <DialogHeader>
          <DialogTitle>Download again</DialogTitle>
          <DialogDescription>
            The certificates are drawn again from this batch's rows and photos.
            {{
              props.verifiable
                ? 'They carry the same signatures and verify links.'
                : 'Names and dates stay as issued.'
            }}
          </DialogDescription>
        </DialogHeader>
        <FormatPicker v-model:format="format" v-model:scale="scale" v-model:folder="folder" />
        <DialogFooter>
          <Button type="button" variant="outline" @click="open = false">Cancel</Button>
          <Button type="submit">Download</Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>
</template>
