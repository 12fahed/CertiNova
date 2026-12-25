<script setup lang="ts">
withDefaults(defineProps<{ as?: 'h2' | 'h3'; variant?: 'eyebrow' | 'serif' }>(), {
  as: 'h2',
  variant: 'eyebrow',
})
</script>

<template>
  <div class="flex items-center justify-between gap-3">
    <component
      :is="as"
      :class="
        variant === 'eyebrow'
          ? 'font-sans text-[13px] font-semibold tracking-wider text-muted-foreground uppercase'
          : 'font-serif text-xl font-medium'
      "
    >
      <slot />
    </component>
    <slot name="actions" />
  </div>
</template>
