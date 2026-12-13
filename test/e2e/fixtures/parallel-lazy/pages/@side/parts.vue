<script setup lang="ts">
const Part = defineAsyncComponent(async () => {
  await gate('part')
  return { render: () => h('p', 'part body') }
})
</script>

<template>
  <div>
    <h2>side parts page</h2>
    <Part />
  </div>
</template>
