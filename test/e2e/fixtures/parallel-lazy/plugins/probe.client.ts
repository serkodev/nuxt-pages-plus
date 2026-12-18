import { loadRouteLocation } from 'vue-router'

// records what the app can observe of its parallel routers, read back by the tests
export default defineNuxtPlugin((nuxtApp) => {
  const w = window as any
  const routers = useParallelRouters()
  const side = routers.side!

  const ready: Record<string, string> = {}
  for (const [name, router] of Object.entries(routers)) {
    ready[name] = 'pending'
    router.isReady().then(() => ready[name] = 'resolved', () => ready[name] = 'rejected')
  }

  w.__snapshot = () => Object.fromEntries(Object.entries(routers).map(([name, router]) => {
    const route = router.currentRoute.value
    return [name, {
      path: route.fullPath,
      title: route.meta.title ?? null,
      matched: route.matched.length,
      fallback: { ...router.fallback },
      isReady: ready[name],
    }]
  }))

  // counts how often an effect that waits for `isReady()` of a router sees it settle
  w.__watchReady = (name: string) => {
    w.__readySettled = 0
    watchEffect(() => {
      routers[name]!.isReady().then(() => w.__readySettled++, () => w.__readySettled++)
    })
  }

  // records how `isReady()` of a router settles for a call made as its route changes
  w.__watchReadyOnChange = (name: string) => {
    watch(routers[name]!.currentRoute, () => {
      routers[name]!.isReady().then(() => w.__readyOnChange = 'resolved', () => w.__readyOnChange = 'rejected')
    }, { flush: 'sync' })
  }

  // the side a page adds its in-component guards to the same log
  const guards: string[] = w.__guards ??= []
  side.beforeEach((to) => {
    guards.push(`beforeEach ${to.fullPath}`)
    if (to.path === '/secret')
      return '/b'
  })
  side.beforeResolve((to) => {
    guards.push(`beforeResolve ${to.fullPath}`)
  })
  side.afterEach((to) => {
    guards.push(`afterEach ${to.fullPath}`)
  })

  if (new URLSearchParams(location.search).has('onerror')) {
    const errors: string[] = w.__routerErrors = []
    side.onError(error => errors.push(String(error?.message ?? error)))
  }

  const vueErrors: string[] = w.__vueErrors = []
  nuxtApp.hook('vue:error', error => vueErrors.push(String((error as Error)?.message ?? error)))

  const unhandled: string[] = w.__unhandled = []
  window.addEventListener('unhandledrejection', event => unhandled.push(String(event.reason?.message ?? event.reason)))

  // resolves once the side page at `path` has loaded
  w.__loadSide = (path: string) => loadRouteLocation(side.resolve(path)).then(() => {})
})
