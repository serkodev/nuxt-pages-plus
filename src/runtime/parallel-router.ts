/* eslint-disable no-console */
import type { RouteLocationNormalizedLoaded, RouteLocationRaw, RouteLocationResolved, Router, RouteRecord } from 'vue-router'
import type { NuxtApp } from '#app'
import type { PagesPlusOptions, ParallelPageOptions } from './types'
import { defu } from 'defu'
import { createMemoryHistory, createRouter } from 'vue-router'
import { defineNuxtPlugin, useRouter } from '#app'
import pagesPlusOptions from '#build/nuxt-pages-plus-options.mjs'
import { reactive, watch } from '#imports'
import { ParallelRouteNotFoundSymbol } from './symbols'
import { toReactive } from './to-reactive'
import { extractParallelRoutePath } from './utils'

export interface ParallelRouter extends Router {
  name?: string
  /**
   * Whether `lazy` is in effect for this router: the option is set and the app started on the
   * client without server-rendered HTML.
   */
  readonly lazy: boolean
  fallback: {
    notFound: boolean
    index: boolean
  }
  hasPath: (path: string | RouteLocationRaw) => boolean
  tryPush: (route: RouteLocationRaw, fallbackRedirect?: string) => ReturnType<Router['push']> | undefined
  sync: () => ReturnType<Router['push']> | undefined
  setSync: (sync: boolean) => void
}

const DEBUG = false

export default defineNuxtPlugin(async (nuxtApp) => {
  const router = useRouter()

  const { separator, parallelPages: pagesOptions } = pagesPlusOptions as unknown as PagesPlusOptions

  if (DEBUG)
    console.log('global router (before)', router.getRoutes())

  const parallelRoutes = router.getRoutes().reduce((acc, route) => {
    const parallelRoutePath = extractParallelRoutePath(route.path, separator)

    if (parallelRoutePath) {
      ; (acc[parallelRoutePath.name] ??= []).push({
        ...route,
        path: parallelRoutePath.path,
      })

      // remove the parallel route from the global router
      if (route.name && router.hasRoute(route.name))
        router.removeRoute(route.name)
    }
    return acc
  }, {} as Record<string, RouteRecord[]>)

  if (DEBUG)
    console.log('parallelRoutes', parallelRoutes)

  // create parallel routers and routes
  const parallelRouters: Record<string, ParallelRouter> = {}
  const _parallelRoutes: Record<string, RouteLocationNormalizedLoaded> = {}
  for (const [group, routes] of Object.entries(parallelRoutes)) {
    const parallelRouter = await createParallelRouter(group, routes, router, pagesOptions[group] ?? {}, nuxtApp)
    parallelRouters[group] = parallelRouter
    _parallelRoutes[group] = toReactive(parallelRouter.currentRoute)

    if (DEBUG)
      console.log(`parallelRouter[${group}]`, parallelRouter.getRoutes())
  }

  if (DEBUG)
    console.log('global router (after)', router.getRoutes())

  return {
    provide: {
      parallelRouters,
      parallelRoutes: _parallelRoutes,
    },
  }
})

async function createParallelRouter(name: string, routes: RouteRecord[], router: Router, parallelPageOptions: Partial<ParallelPageOptions>, nuxtApp: NuxtApp): Promise<ParallelRouter> {
  const options = defu(parallelPageOptions, {
    mode: 'sync',
    sync: 'pre',
    index: '/~index',
    fallback: true,
    lazy: false,
  } satisfies ParallelPageOptions)

  const parallelRouter = createRouter({
    history: createMemoryHistory(),
    routes,
  })

  // Server-rendered HTML hydrates against the loaded pages, so only an app that starts without it
  // can be lazy.
  const lazy = options.lazy && import.meta.client && !nuxtApp.payload.serverRendered

  // The app does not wait for a lazy router while it is starting, which lasts until the app's
  // first render has ended and the router's first navigation has settled. After that the app
  // waits for it as it does without `lazy`.
  let starting = lazy
  let firstPage = lazy ? parallelRouter.isReady() : undefined
  const started = firstPage && Promise.all([
    new Promise(resolve => nuxtApp.hooks.hookOnce('app:suspense:resolve', resolve)),
    firstPage.catch(() => {}),
  ]).then(() => {
    starting = false
  })

  // vue-router reports a failed first navigation only to the calls that already wait for it. The app
  // can ask later than that, for example in the setup of a layout that renders after other data has
  // loaded, so a lazy router keeps the outcome until a navigation succeeds, which is when the
  // current route changes. The watcher is the first on that route, so a call the app makes as the
  // route changes gets vue-router's answer. `isReady()` itself must not read the route: an effect
  // that calls it would run again on every navigation. Each call gets a promise of its own, as it
  // does from vue-router.
  if (firstPage) {
    watch(parallelRouter.currentRoute, () => {
      firstPage = undefined
    }, { flush: 'sync', once: true })
  }
  function isReady() {
    return firstPage ? firstPage.then(() => {}) : parallelRouter.isReady()
  }

  // add a not-found route to detect not found routes
  // to prevent "No match found for location with path" console warning from vue-router
  parallelRouter.addRoute({
    path: '/:all(.*)*',
    name: ParallelRouteNotFoundSymbol,
    component: { render: () => undefined },
  })

  function resolvePath(route: string | RouteLocationRaw): RouteLocationResolved | undefined {
    const path = typeof route === 'string' ? route : route.path
    if (path === undefined)
      return undefined

    const resolved = parallelRouter.resolve(path)
    if (resolved.name === ParallelRouteNotFoundSymbol)
      return undefined

    return resolved
  }

  function hasPath(route: string | RouteLocationRaw) {
    return resolvePath(route) !== undefined
  }

  const fallback = reactive({
    notFound: false,
    index: false,
  })

  // Nothing waits for a navigation that starts while starting, so the next request can arrive
  // while it is in flight. Nuxt's forced replace at `app:created` asks again for the place
  // `init()` is loading, and vue-router would restart that navigation and run every guard twice.
  // A request for the router's destination joins the navigation to it instead. A navigation that
  // failed stays the destination until the router has started, because asking again before the
  // app waits for the answer could only fail and report the same error again.
  let destination: { fullPath: string, navigation: ReturnType<Router['push']> } | undefined
  function pushOrJoin(to: RouteLocationRaw) {
    if (!starting && !destination)
      return parallelRouter.push(to)

    const { fullPath } = parallelRouter.resolve(to)
    if (destination?.fullPath !== fullPath) {
      const next = destination = { fullPath, navigation: parallelRouter.push(to) }
      const clear = () => {
        if (destination === next)
          destination = undefined
      }
      next.navigation.then(clear, () => started?.then(clear))
    }
    return destination.navigation
  }

  // The app can also navigate the router itself, which takes over from the navigation in flight.
  if (lazy) {
    parallelRouter.beforeEach((to) => {
      if ((to.redirectedFrom ?? to).fullPath !== destination?.fullPath)
        destination = undefined
    })
  }

  // Calls made while starting overlap, so an older one can finish after a newer one has written
  // `fallback`. Only the latest call may write it then.
  let calls = 0

  // try to push the path, if not found, try to push the not found path
  function tryPush(route: RouteLocationRaw, fallbackRedirect = typeof options.fallback === 'object' && options.fallback.redirect) {
    const normalizedRoute = typeof route === 'string'
      ? route
      : {
        path: route.path,
        query: route.query,
        hash: route.hash,
      } satisfies RouteLocationRaw

    function pushWithFallback(route: RouteLocationRaw, ...fallbacks: (string | undefined)[]) {
      if (options.fallback === false || hasPath(route))
        return pushOrJoin(route)

      for (const _path of fallbacks) {
        if (_path !== undefined)
          return pushOrJoin(_path)
      }
    }

    const call = ++calls
    const whileStarting = starting
    const push = pushWithFallback(normalizedRoute, fallbackRedirect || undefined)
    if (push) {
      return push.then(() => {
        if (whileStarting && call !== calls)
          return

        Object.assign(fallback, {
          notFound: false,
          index: false,
        })
      })
    } else {
      fallback.notFound = true
    }
  }

  // sync the parallel router with the global router
  function sync() {
    return tryPush(router.currentRoute.value)
  }

  function setSync(sync: boolean) {
    options.mode = sync ? 'sync' : 'manual'
  }

  async function init() {
    async function tryIndex() {
      const pushIndex = options.index && tryPush(options.index)
      if (pushIndex) {
        await pushIndex
      } else {
        fallback.index = true
      }
    }

    if (options.mode === 'manual') {
      await tryIndex()
    } else {
      const initSync = sync()
      if (initSync) {
        await initSync
      } else {
        await tryIndex()
      }
    }
  }

  // vue-router reports a failed navigation itself, to its `onError` listeners or else to the
  // console, so a navigation that nothing waits for only has to keep its rejection handled.
  function unlessStarting(navigation: Promise<unknown> | undefined) {
    if (!starting)
      return navigation

    navigation?.catch(() => {})
  }

  await unlessStarting(init())

  // sync parallel routers with the global router
  router.beforeResolve(async (to) => {
    if (options.sync === 'pre' && options.mode === 'sync')
      await unlessStarting(tryPush(to))
  })

  router.afterEach((to) => {
    if (options.sync === 'post' && options.mode === 'sync')
      unlessStarting(tryPush(to))
  })

  return {
    ...parallelRouter,
    name,
    lazy,
    isReady,
    fallback,
    hasPath,
    tryPush,
    sync,
    setSync,
  }
}
