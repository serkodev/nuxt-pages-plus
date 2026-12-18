<script setup lang="ts">
import type { RouteLocationNormalizedLoaded } from 'vue-router'
import { loadRouteLocation } from 'vue-router'

const query = useRoute().query
const side = useParallelRouter('side')!
const sideRoute = useParallelRoute('side')!

if (import.meta.client)
  (window as any).__atSetup = (window as any).__snapshot()

onMounted(() => {
  (window as any).__emptyAtMount = [...document.querySelectorAll('aside')].filter(view => !view.querySelector('h2')).map(view => view.id)
})

// `?pin=current` pins the side route that setup reads, `?pin=<path>` the side route that path resolves to
const pinned = typeof query.pin === 'string'
  ? query.pin === 'current' ? side.currentRoute.value : side.resolve(query.pin) as RouteLocationNormalizedLoaded
  : undefined

// the hooks an unkeyed `<Transition>` around the side view runs, as `<hook> <text of the element>`
function logTransition(hook: string, el: Element) {
  ((window as any).__transitions ??= []).push(`${hook} ${el.textContent?.trim()}`)
}

const preview = shallowRef<RouteLocationNormalizedLoaded>()
async function previewB() {
  preview.value = await loadRouteLocation(side.resolve('/b'))
}
</script>

<template>
  <div>
    <nav>
      <NuxtLink to="/a">
        Go to a
      </NuxtLink>
      <NuxtLink to="/a?again">
        Go to a again
      </NuxtLink>
      <NuxtLink to="/b">
        Go to b
      </NuxtLink>
      <NuxtLink to="/secret">
        Go to secret
      </NuxtLink>
      <NuxtLink to="/item/2">
        Go to item 2
      </NuxtLink>
      <NuxtLink to="/hostpage">
        Go to hostpage
      </NuxtLink>
      <NuxtLink to="/slowmain">
        Go to slowmain
      </NuxtLink>
      <button v-if="query.preview !== undefined" type="button" @click="previewB">
        Preview b
      </button>
    </nav>
    <main id="main">
      <NuxtPage />
    </main>
    <aside id="side">
      <PlusParallelPage name="side" />
    </aside>
    <aside v-if="pinned" id="pinned">
      <PlusParallelPage name="side" :route="pinned" />
    </aside>
    <aside v-if="preview" id="preview">
      <PlusParallelPage name="side" :route="preview" />
    </aside>
    <aside id="manual">
      <PlusParallelPage name="manual" />
    </aside>
    <aside id="bare">
      <PlusParallelPage name="bare" />
    </aside>
    <aside id="post">
      <PlusParallelPage name="post" />
    </aside>
    <aside v-if="query.transition !== undefined" id="transition">
      <Transition name="fade" mode="out-in">
        <PlusParallelPage :key="sideRoute.path" name="side" />
      </Transition>
    </aside>
    <aside v-if="query.unkeyed !== undefined" id="unkeyed">
      <Transition name="fade" @before-enter="el => logTransition('enter', el)" @before-leave="el => logTransition('leave', el)">
        <PlusParallelPage name="side" />
      </Transition>
    </aside>
  </div>
</template>

<style>
.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.1s;
}
.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}
</style>
