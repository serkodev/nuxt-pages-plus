<script lang="ts">
function log(entry: string) {
  if (import.meta.client)
    ((window as any).__guards ??= []).push(entry)
}

export default {
  beforeRouteEnter(to: { fullPath: string }) {
    log(`beforeRouteEnter ${to.fullPath}`)
  },
  beforeRouteUpdate(to: { fullPath: string }) {
    log(`beforeRouteUpdate ${to.fullPath}`)
  },
  beforeRouteLeave(to: { fullPath: string }) {
    log(`beforeRouteLeave ${to.fullPath}`)
  },
}
</script>

<script setup lang="ts">
definePageMeta({ title: 'Side A' })

const draft = ref('')

onBeforeRouteUpdate((to) => {
  log(`onBeforeRouteUpdate ${to.fullPath}`)
})

onBeforeRouteLeave((to) => {
  log(`onBeforeRouteLeave ${to.fullPath}`)
})
</script>

<template>
  <div>
    <h2>side a page</h2>
    <input id="a-draft" v-model="draft">
  </div>
</template>
