<script setup lang="ts">
import { useData } from 'vitepress'
import DefaultTheme, { useSidebar } from 'vitepress/theme-without-fonts'
import NotFoundPage from './components/NotFoundPage.vue'
import OpenAppButton from './components/OpenAppButton.vue'
import SiteFooter from './components/SiteFooter.vue'

const { Layout } = DefaultTheme
const { page } = useData()
const { hasSidebar } = useSidebar()
</script>

<template>
  <Layout>
    <template #nav-bar-content-after>
      <OpenAppButton />
    </template>
    <template #not-found>
      <NotFoundPage />
    </template>
    <template #layout-bottom>
      <SiteFooter v-if="!hasSidebar || page.isNotFound" />
    </template>
  </Layout>
</template>
