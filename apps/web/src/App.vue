<script setup lang="ts">
const sampleId = 'CN-2026-0001'
</script>

<template>
  <main class="mx-auto flex min-h-svh max-w-2xl flex-col justify-center gap-6 px-6 py-16">
    <p class="text-sm font-medium tracking-wide text-brand uppercase">CertiNova</p>
    <h1 class="text-4xl leading-tight font-semibold text-balance">
      Bulk certificates, made and verified on your device.
    </h1>
    <p class="text-lg text-muted-foreground">
      Design a template, add your recipients, and sign every certificate locally. Nothing leaves
      your device unless you choose to share it.
    </p>
    <div class="rounded-lg border bg-card p-5">
      <p class="text-sm text-muted-foreground">Certificate ID</p>
      <p class="mt-1 font-mono text-base">{{ sampleId }}</p>
      <p class="mt-3 inline-flex rounded-md bg-good-soft px-2 py-0.5 text-sm text-good">Valid</p>
    </div>
    <div>
      <button
        type="button"
        class="rounded-md bg-primary px-4 py-2 font-medium text-primary-foreground hover:bg-action-hover disabled:opacity-60"
        disabled
      >
        Coming soon
      </button>
    </div>
  </main>
</template>
