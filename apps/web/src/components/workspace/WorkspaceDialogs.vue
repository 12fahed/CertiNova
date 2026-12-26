<script setup lang="ts">
import { computed, defineAsyncComponent, shallowRef, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import NameDialog from '@/components/common/NameDialog.vue'
import { useWorkspaceDialogs, type WorkspaceDialog } from '@/composables/useWorkspaceDialogs.ts'
import { useWorkspaceActions } from '@/database/actions.ts'
import { useDesignActions } from '@/database/design-actions.ts'
import { useRecipientActions } from '@/database/recipient-actions.ts'
import { useWorkspaceContents } from '@/database/contents.ts'
import { folderContents, subtreeIds } from '@/database/folders.ts'
import { plural } from '@/lib/format.ts'

// The design dialog pulls in the render engine's checks: load it on first use.
const NewDesignDialog = defineAsyncComponent(
  () => import('@/components/project/NewDesignDialog.vue'),
)
const NewListDialog = defineAsyncComponent(
  () => import('@/components/recipients/NewListDialog.vue'),
)

const dialogs = useWorkspaceDialogs()
const actions = useWorkspaceActions()
const designActions = useDesignActions()
const listActions = useRecipientActions()
const contents = useWorkspaceContents()
const router = useRouter()
const route = useRoute()

// Keeps the last dialog's words while it animates closed.
const dialog = shallowRef<WorkspaceDialog | null>(null)
watch(
  () => dialogs.current.value,
  (next) => {
    if (next) dialog.value = next
  },
)
const isOpen = (kind: 'name' | 'delete'): boolean => {
  const current = dialogs.current.value
  if (!current || current.kind === 'new-design' || current.kind === 'new-list') return false
  return current.kind.startsWith('delete') === (kind === 'delete')
}
const isName = computed(() => isOpen('name'))
const isDelete = computed(() => isOpen('delete'))
const isNewDesign = computed(() => dialogs.current.value?.kind === 'new-design')
const newDesignProject = computed(() =>
  dialog.value?.kind === 'new-design' ? dialog.value.projectId : '',
)
const isNewList = computed(() => dialogs.current.value?.kind === 'new-list')
const newListProject = computed(() =>
  dialog.value?.kind === 'new-list' ? dialog.value.projectId : '',
)

function setOpen(open: boolean): void {
  if (!open) dialogs.close()
}

const nameCopy = computed(() => {
  const d = dialog.value
  switch (d?.kind) {
    case 'new-project':
      return { title: 'New project', label: 'Project name', submitLabel: 'Create', initial: '' }
    case 'new-folder':
      return { title: 'New folder', label: 'Folder name', submitLabel: 'Create', initial: '' }
    case 'rename-project':
      return {
        title: 'Rename project',
        label: 'Project name',
        submitLabel: 'Rename',
        initial: d.item.name,
      }
    case 'rename-folder':
      return {
        title: 'Rename folder',
        label: 'Folder name',
        submitLabel: 'Rename',
        initial: d.item.name,
      }
    case 'rename-design':
      return {
        title: 'Rename design',
        label: 'Design name',
        submitLabel: 'Rename',
        initial: d.item.name,
      }
    case 'rename-list':
      return {
        title: 'Rename list',
        label: 'List name',
        submitLabel: 'Rename',
        initial: d.item.name,
      }
    default:
      return { title: '', label: '', submitLabel: '', initial: '' }
  }
})

async function submitName(name: string): Promise<void> {
  const d = dialog.value
  switch (d?.kind) {
    case 'new-project': {
      const project = await actions.createProject({ name, folderId: d.folderId })
      await router.push(`/projects/${project.id}`)
      break
    }
    case 'new-folder': {
      const folder = await actions.createFolder({ name, parentId: d.parentId })
      await router.push(`/folders/${folder.id}`)
      break
    }
    case 'rename-project':
      await actions.renameProject(d.item.id, name)
      break
    case 'rename-folder':
      await actions.renameFolder(d.item.id, name)
      break
    case 'rename-design':
      await designActions.rename(d.item.id, name)
      break
    case 'rename-list':
      await listActions.rename(d.item.id, name)
      break
  }
}

function describeDelete(d: WorkspaceDialog | null): string {
  if (d?.kind === 'delete-project') {
    return `“${d.item.name}” and its designs, recipient lists and issued batches will be removed from this device.`
  }
  if (d?.kind === 'delete-folder') {
    const inside = folderContents(contents.folders.value, contents.projects.value, d.item.id)
    const parts = [
      inside.folders > 0 ? plural(inside.folders, 'subfolder') : '',
      inside.projects > 0 ? plural(inside.projects, 'project') : '',
    ].filter(Boolean)
    const what = parts.length > 0 ? `, its ${parts.join(' and ')}` : ''
    return `“${d.item.name}”${what} and everything in them will be removed from this device.`
  }
  if (d?.kind === 'delete-design') {
    return `“${d.item.name}” and its saved versions will be removed from this device. Issued batches keep the version they used.`
  }
  if (d?.kind === 'delete-list') {
    return `“${d.item.name}”, its rows and photos will be removed from this device. Issued batches keep their own copy.`
  }
  return ''
}

const deleteTitles: Partial<Record<WorkspaceDialog['kind'], string>> = {
  'delete-folder': 'Delete this folder?',
  'delete-project': 'Delete this project?',
  'delete-design': 'Delete this design?',
  'delete-list': 'Delete this list?',
}

const deleteCopy = computed(() => ({
  title: (dialog.value && deleteTitles[dialog.value.kind]) ?? '',
  description: describeDelete(dialog.value),
}))

async function confirmDelete(): Promise<void> {
  const d = dialog.value
  if (d?.kind === 'delete-project') {
    await actions.deleteProject(d.item.id)
    if (route.params['projectId'] === d.item.id) await router.push('/')
  } else if (d?.kind === 'delete-design') {
    await designActions.delete(d.item.id)
  } else if (d?.kind === 'delete-list') {
    await listActions.delete(d.item.id)
    if (route.params['listId'] === d.item.id)
      await router.push(`/projects/${route.params['projectId']}`)
  } else if (d?.kind === 'delete-folder') {
    const removed = subtreeIds(contents.folders.value, d.item.id)
    const parentId = contents.folders.value.find((f) => f.id === d.item.id)?.parentId ?? null
    const viewing = route.params['folderId']
    await actions.deleteFolder(d.item.id)
    if (typeof viewing === 'string' && removed.has(viewing)) {
      await router.push(parentId ? `/folders/${parentId}` : '/')
    }
  }
}
</script>

<template>
  <NameDialog
    :open="isName"
    :title="nameCopy.title"
    :label="nameCopy.label"
    :submit-label="nameCopy.submitLabel"
    :initial="nameCopy.initial"
    :submit="submitName"
    @update:open="setOpen"
  />
  <ConfirmDialog
    :open="isDelete"
    :title="deleteCopy.title"
    :description="deleteCopy.description"
    confirm-label="Delete"
    :confirm="confirmDelete"
    @update:open="setOpen"
  />
  <NewDesignDialog
    v-if="newDesignProject"
    :open="isNewDesign"
    :project-id="newDesignProject"
    @update:open="setOpen"
  />
  <NewListDialog
    v-if="newListProject"
    :open="isNewList"
    :project-id="newListProject"
    @update:open="setOpen"
  />
</template>
