<script setup lang="ts">
import type { RouteLocationNormalizedLoaded } from 'vue-router'
import type { PagesPlusOptions } from '../types'
import { loadRouteLocation, viewDepthKey } from 'vue-router'
import pagesPlusOptions from '#build/nuxt-pages-plus-options.mjs'
import { computed, inject, provide, shallowRef, unref, useParallelRouter, watch } from '#imports'
import { ParallelRouteNotFoundSymbol, ParallelRouterSymbol, ParallelRouteSymbol } from '../symbols'

const props = defineProps<{
  // Unique name of the parallel router
  name: string

  // Hide view when fallback
  hideFallback?: boolean

  // Name of the router view to use
  routerViewName?: string

  // Render this route instead of the parallel router's current (top) route.
  // Enables rendering a specific entry of a parallel stack — e.g. a lower layer
  // of an N-deep modal stack rendered behind the top one.
  route?: RouteLocationNormalizedLoaded
}>()

const slots = defineSlots<{
  'not-found': () => any
  'index': () => any
}>()

const { experimental } = pagesPlusOptions as unknown as PagesPlusOptions

const parentRouterName = inject(ParallelRouterSymbol, undefined)

const routerName = computed(() => {
  const name = unref(parentRouterName)
  return name ? `${name}/${props.name}` : props.name
})

provide(viewDepthKey, 0)
provide(ParallelRouterSymbol, routerName)

const router = computed(() => useParallelRouter(routerName.value))
const renderRoute = computed(() => props.route ?? router.value?.currentRoute.value)
const hasRouteOverride = computed(() => props.route != null)

// Consumers capture their route object in setup, so a context change must rerun setup.
const contextKey = computed(() => hasRouteOverride.value ? 'explicit' : 'shared')

provide(ParallelRouteSymbol, {
  route: renderRoute,
  isOverride: hasRouteOverride,
})

const routerKey = experimental?.parallelPageMetaKey
  ? computed(() => {
      if (!renderRoute.value)
        return

      const source = renderRoute.value?.meta.key
      return typeof source === 'function' ? source(renderRoute.value) : undefined
    })
  : undefined

const fallbackSlot = computed(() => {
  if (props.hideFallback)
    return

  return (router.value?.fallback.notFound && slots['not-found'])
    || (router.value?.fallback.index && slots.index)
})

const hide = computed(() => {
  return props.hideFallback && (router.value?.fallback.index || router.value?.fallback.notFound)
})

// The negation of the test vue-router's navigations use to tell a component from a function that
// loads one. `loadRouteLocation()` calls every function without a `displayName`.
function needsLoading(route: RouteLocationNormalizedLoaded) {
  return route.matched.some(record => Object.values(record.components ?? {}).some(component =>
    typeof component === 'function' && !('displayName' in component) && !('props' in component) && !('__vccOpts' in component)))
}

// A lazy router has not loaded every page a `route` prop can name, for example one from
// `router.resolve()` in setup while the first navigation is in flight. `<RouterView>` would render
// the loader function, so the view stays empty until vue-router has loaded the route. A failed
// load reaches Vue's error handling through the promise the watcher returns.
const loadingRoute = shallowRef<RouteLocationNormalizedLoaded>()
watch(() => router.value?.lazy && props.route, (route) => {
  const loading = loadingRoute.value = route && needsLoading(route) ? route : undefined
  if (loading) {
    return loadRouteLocation(loading).then(() => {
      if (loadingRoute.value === loading)
        loadingRoute.value = undefined
    })
  }
}, { immediate: true })

// The page of a lazy router arrives after the app has rendered, so the template gives it its own
// `<Suspense>`: its async setup must not hold up a Suspense outside the view. Each page gets a new
// boundary, so the view is empty while the async setup of the next page runs, as it is without
// `lazy`. One boundary for every page would keep showing the page the router has left. A keyed
// Suspense as the view's root breaks a `<Transition mode="out-in">` around the view, hence the
// wrapper element, which a route with no page to show does without. The key is on the wrapper, so
// a `<Transition>` around the view sees the page change, as it does without `lazy`.
</script>

<template>
  <div v-if="fallbackSlot" :key="contextKey">
    <component :is="fallbackSlot" />
  </div>
  <RouterView
    v-else-if="router && !hide && !loadingRoute"
    v-slot="{ Component }"
    :key="routerKey"
    :name="routerViewName"
    :route="renderRoute"
    v-bind="$attrs"
  >
    <div v-if="router.lazy && Component && renderRoute?.name !== ParallelRouteNotFoundSymbol" :key="Component.type as PropertyKey">
      <Suspense>
        <component :is="Component" :key="contextKey" />
      </Suspense>
    </div>
    <component :is="Component" v-else :key="contextKey" />
  </RouterView>
</template>
