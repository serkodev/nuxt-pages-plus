<script setup lang="ts">
const child = ref<{ readDraft?: () => string }>()
const observed = ref('')
</script>

<template>
  <div>
    <p>side nest layout</p>
    <RouterView v-slot="{ Component }">
      <component :is="Component" ref="child" />
    </RouterView>
    <button type="button" @click="observed = child?.readDraft?.() ?? 'not exposed'">
      Read child
    </button>
    <output id="observed">{{ observed }}</output>
  </div>
</template>
