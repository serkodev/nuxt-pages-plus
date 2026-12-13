<script setup lang="ts">
const route = useParentRoute()
</script>

<template>
  <div>
    <h2>side item page</h2>
    <p class="item-id">
      {{ route.params.id }}
    </p>
  </div>
</template>
