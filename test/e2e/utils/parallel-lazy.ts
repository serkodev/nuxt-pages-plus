import type { Page, Route } from 'playwright-core'
import { createPage, url } from '@nuxt/test-utils/e2e'

// headings of the parallel-lazy fixture's parallel pages; each one is only in its page's chunk
export const SIDE_A = 'side a page'
export const SIDE_B = 'side b page'
export const SIDE_INDEX = 'side index page'
export const SIDE_SECRET = 'side secret page'
export const SIDE_ITEM = 'side item page'
export const SIDE_CACHED_ONE = 'side cached one page'
export const SIDE_CACHED_TWO = 'side cached two page'
export const SIDE_NEST = 'side nest layout'
export const SIDE_NESTED_CHILD = 'side nested child page'
export const SIDE_ASYNCMAIN = 'side asyncmain page'
export const SIDE_HOSTPAGE = 'side hostpage page'
export const SIDE_PARTS = 'side parts page'
export const MANUAL_INDEX = 'manual index page'
export const BARE_A = 'bare a page'
export const POST_A = 'post a page'

const MARKERS = [SIDE_A, SIDE_B, SIDE_INDEX, SIDE_SECRET, SIDE_ITEM, SIDE_CACHED_ONE, SIDE_CACHED_TWO, SIDE_NEST, SIDE_NESTED_CHILD, SIDE_ASYNCMAIN, SIDE_HOSTPAGE, SIDE_PARTS, MANUAL_INDEX, BARE_A, POST_A]

export const LOAD_ERROR = 'Failed to fetch dynamically imported module'

type RouterName = 'side' | 'manual' | 'bare' | 'post'

interface RouterSnapshot {
  path: string
  title: string | null
  matched: number
  fallback: { notFound: boolean, index: boolean }
  isReady: 'pending' | 'resolved' | 'rejected'
}

/**
 * First loads of the fixture, each with the router the tests read and its first page.
 * `loaded` is what that router holds once its first page has loaded, which is what app setup reads
 * with `lazy` off.
 */
export const FIRST_LOADS: { name: string, path: string, router: RouterName, page?: string, loaded: RouterSnapshot }[] = [
  {
    name: 'a matching path',
    path: '/a',
    router: 'side',
    page: SIDE_A,
    loaded: { path: '/a', title: 'Side A', matched: 1, fallback: { notFound: false, index: false }, isReady: 'resolved' },
  },
  {
    name: 'an index fallback',
    path: '/',
    router: 'side',
    page: SIDE_INDEX,
    loaded: { path: '/~index', title: 'Side index', matched: 1, fallback: { notFound: true, index: false }, isReady: 'resolved' },
  },
  {
    name: 'a not-found path',
    path: '/b',
    router: 'bare',
    loaded: { path: '/', title: null, matched: 0, fallback: { notFound: true, index: true }, isReady: 'pending' },
  },
  {
    name: 'manual mode',
    path: '/a',
    router: 'manual',
    page: MANUAL_INDEX,
    loaded: { path: '/~index', title: null, matched: 1, fallback: { notFound: false, index: false }, isReady: 'resolved' },
  },
]

/** The in-component guards of the side a page on the walk /a, /a?again, /b, /a, in the order they run. */
export const SIDE_A_WALK = [
  'beforeRouteEnter /a',
  'beforeRouteUpdate /a?again',
  'onBeforeRouteUpdate /a?again',
  'beforeRouteLeave /b',
  'onBeforeRouteLeave /b',
  'beforeRouteEnter /a',
]

/**
 * Routes the app's chunks through the test, so it can hold or fail the chunk of a parallel page
 * and count how often that chunk was requested.
 */
export async function controlChunks(page: Page) {
  const requests = new Map<string, number>()
  const arrivals = new Map<string, () => void>()
  const answers = new Map<string, () => void>()
  const holds = new Map<string, Promise<void>>()
  const failing = new Set<string>()

  async function handle(route: Route) {
    const response = await route.fetch()
    const body = await response.text()
    const marker = MARKERS.find(marker => body.includes(marker))
    if (!marker)
      return route.fulfill({ response, body })

    requests.set(marker, (requests.get(marker) ?? 0) + 1)
    arrivals.get(marker)?.()
    await holds.get(marker)
    if (failing.has(marker))
      await route.abort()
    else
      await route.fulfill({ response, body })
    answers.get(marker)?.()
  }

  // closing the page drops the requests still held
  await page.route('**/_nuxt/**', route => handle(route).catch(() => {}))

  return {
    /** Holds the chunk until the returned function is called. */
    hold(marker: string) {
      let release!: () => void
      holds.set(marker, new Promise(resolve => release = resolve))
      return () => {
        holds.delete(marker)
        release()
      }
    },
    /** Fails the chunk, also when it is released after a hold. */
    fail(marker: string) {
      failing.add(marker)
    },
    recover(marker: string) {
      failing.delete(marker)
    },
    /** Resolves once the chunk has been requested. */
    requested(marker: string) {
      return new Promise<void>(resolve => arrivals.set(marker, resolve))
    },
    /** Resolves once the chunk has been delivered or failed. */
    answered(marker: string) {
      return new Promise<void>(resolve => answers.set(marker, resolve))
    },
    requests(marker: string) {
      return requests.get(marker) ?? 0
    },
  }
}

/** Opens a page that records its errors and console errors and warnings, with its chunks under control. */
export async function open(path: string) {
  const page = await createPage()
  const chunks = await controlChunks(page)
  const errors: string[] = []
  page.on('pageerror', error => errors.push(`pageerror: ${error.message}`))
  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning')
      errors.push(`${message.type()}: ${message.text()}`)
  })
  return {
    page,
    chunks,
    errors,
    goto: () => page.goto(url(path), { waitUntil: 'commit' }),
    async close() {
      await page.unrouteAll({ behavior: 'ignoreErrors' })
      await page.close()
    },
  }
}

export function heading(page: Page, name: string) {
  return page.getByRole('heading', { name, exact: true })
}

/** The page heading of the main view at `path`. */
export function mainHeading(page: Page, path: string) {
  return page.locator('#main').getByRole('heading', { name: `main ${path}`, exact: true })
}

/** The headings a parallel view shows. */
export function viewHeadings(page: Page, view: string) {
  return page.locator(`#${view} h2`).allTextContents()
}

/** What app setup read from each parallel router. */
export function atSetup(page: Page): Promise<Record<RouterName, RouterSnapshot>> {
  return page.evaluate(() => (window as any).__atSetup)
}

/** What each parallel router holds now. */
export function snapshot(page: Page): Promise<Record<RouterName, RouterSnapshot>> {
  return page.evaluate(() => (window as any).__snapshot())
}

/** How an `isReady()` call made now on the side router settles. */
export function lateIsReady(page: Page): Promise<'resolved' | 'rejected' | 'pending'> {
  return page.evaluate(() => Promise.race([
    (window as any).useNuxtApp().$parallelRouters.side.isReady().then(() => 'resolved', () => 'rejected'),
    new Promise(resolve => setTimeout(resolve, 100, 'pending')),
  ]))
}

/** Starts an effect that waits for `isReady()` of the router `name`. */
export function watchReady(page: Page, name: RouterName) {
  return page.evaluate(name => (window as any).__watchReady(name), name)
}

/** How often the effect of `watchReady` has seen `isReady()` settle. */
export function readySettled(page: Page): Promise<number> {
  return page.evaluate(() => (window as any).__readySettled)
}

/** The guards that ran on the side router, in order, as `<guard> <to.fullPath>`. */
export function guardLog(page: Page): Promise<string[]> {
  return page.evaluate(() => (window as any).__guards ?? [])
}

/** The errors that reached the vue:error hook. */
export function vueErrors(page: Page): Promise<string[]> {
  return page.evaluate(() => (window as any).__vueErrors)
}

/** The parallel views that showed no page when the app mounted. */
export function emptyAtMount(page: Page): Promise<string[]> {
  return page.evaluate(() => (window as any).__emptyAtMount)
}

/** Resolves once the side page at `path` has loaded and the tasks its arrival queued have run. */
export function sidePageLoaded(page: Page, path: string) {
  return page.evaluate(async (path) => {
    await (window as any).__loadSide(path)
    await new Promise(resolve => setTimeout(resolve))
  }, path)
}

/** Lets the tasks queued so far run, such as the `unhandledrejection` events of rejections nothing handled. */
export function settle(page: Page) {
  return page.evaluate(() => new Promise(resolve => setTimeout(resolve)))
}

/** Resolves once `count` setups wait at the fixture's gate `name`. */
export async function gateWaiting(page: Page, name: string, count = 1) {
  await page.waitForFunction(([name, count]) => ((window as any).__gates?.[name]?.waiting ?? 0) >= count, [name, count] as const)
}

/** Lets the setups waiting at the fixture's gate `name` go on. */
export function openGate(page: Page, name: string) {
  return page.evaluate(name => (window as any).__gates[name].open(), name)
}

/** Navigates the main router and resolves when the navigation has finished. */
export function navigate(page: Page, path: string) {
  return page.evaluate(path => (window as any).useNuxtApp().$router.push(path), path)
}

/** Walks /a, /a?again, /b, /a and returns the in-component guards of the side a page that ran. */
export async function walkSideA(page: Page) {
  const side = page.locator('#side')
  await side.getByRole('heading', { name: SIDE_A, exact: true }).waitFor()
  await page.getByRole('link', { name: 'Go to a again' }).click()
  await page.waitForURL(url('/a?again'))
  await page.getByRole('link', { name: 'Go to b' }).click()
  await side.getByRole('heading', { name: SIDE_B, exact: true }).waitFor()
  await page.getByRole('link', { name: 'Go to a', exact: true }).click()
  await side.getByRole('heading', { name: SIDE_A, exact: true }).waitFor()
  return (await guardLog(page)).filter(entry => /^(?:beforeRoute|onBeforeRoute)/.test(entry))
}
