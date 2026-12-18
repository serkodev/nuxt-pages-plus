<script setup lang="ts">
const draft = ref('')
defineExpose({ readDraft: () => draft.value })
</script>

<template>
  <div>
    <h2>side nested child page</h2>
    <input id="child-draft" v-model="draft">
  </div>
</template>
