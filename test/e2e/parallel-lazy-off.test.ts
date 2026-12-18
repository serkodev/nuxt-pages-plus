import { fileURLToPath } from 'node:url'
import { setup } from '@nuxt/test-utils/e2e'
import { describe, expect, it } from 'vitest'
import { atSetup, emptyAtMount, FIRST_LOADS, gateWaiting, heading, mainHeading, navigate, open, openGate, SIDE_A, SIDE_A_WALK, SIDE_B, SIDE_PARTS, sidePageLoaded, snapshot, viewHeadings, walkSideA } from './utils/parallel-lazy'

// the parallel-lazy fixture with `lazy` off: what the lazy suite compares against
describe('parallel-lazy fixture with lazy off', async () => {
  await setup({
    rootDir: fileURLToPath(new URL('./fixtures/parallel-lazy', import.meta.url)),
    browser: true,
    setupTimeout: 600_000,
    nuxtConfig: {
      pagesPlus: {
        parallelPages: {
          side: { lazy: false },
          manual: { lazy: false },
          bare: { lazy: false },
          post: { lazy: false },
        },
      },
    },
  })

  it('mounts the app with its first parallel pages', async () => {
    const { page, errors, goto, close } = await open('/a')

    await goto()
    await mainHeading(page, '/a').waitFor()
    expect(await emptyAtMount(page)).toEqual([])
    expect(await page.evaluate(() => (window as any).useNuxtApp().$parallelRouters.side.lazy)).toBe(false)
    expect(errors).toEqual([])

    await close()
  }, 120_000)

  it.each(FIRST_LOADS)('gives app setup the loaded route on $name', async ({ path, router, loaded }) => {
    const { page, goto, close } = await open(path)

    await goto()
    await mainHeading(page, path).waitFor()
    expect((await atSetup(page))[router]).toEqual(loaded)

    await close()
  }, 120_000)

  it('runs the in-component guards of the first page', async () => {
    const { page, goto, close } = await open('/a')

    await goto()
    expect(await walkSideA(page)).toEqual(SIDE_A_WALK)

    await close()
  }, 120_000)

  it('ends on the place the module asks for after the app moved the parallel router while it starts', async () => {
    const { page, goto, close } = await open('/a?takeover')

    await goto()
    await mainHeading(page, '/a').waitFor()
    await sidePageLoaded(page, '/a')
    expect(await viewHeadings(page, 'side')).toEqual([SIDE_A])
    expect((await snapshot(page)).side.path).toBe('/a?takeover')

    await close()
  }, 120_000)

  it('shows the Nuxt error page when the first parallel page fails to load', async () => {
    const { page, chunks, goto, close } = await open('/a')
    chunks.fail(SIDE_A)

    await goto()
    await heading(page, '500').waitFor()
    expect(await page.locator('#main').count()).toBe(0)

    await close()
  }, 120_000)

  it('renders the page of a view without a wrapper element', async () => {
    const { page, goto, close } = await open('/b')

    await goto()
    await page.locator('#side').getByRole('heading', { name: SIDE_B, exact: true }).waitFor()
    expect(await page.locator('#side > h2').textContent()).toBe(SIDE_B)

    await close()
  }, 120_000)

  it('shows a page on a later navigation before an async component in it has loaded', async () => {
    const { page, goto, close } = await open('/a')

    await goto()
    await mainHeading(page, '/a').waitFor()
    await navigate(page, '/parts')
    await gateWaiting(page, 'part')
    await page.locator('#side').getByRole('heading', { name: SIDE_PARTS, exact: true }).waitFor()
    expect(await page.locator('#side').textContent()).toBe(SIDE_PARTS)

    await close()
  }, 120_000)

  it('runs the hooks of an unkeyed `<Transition>` around the view when the page changes', async () => {
    const { page, goto, close } = await open('/a?unkeyed')

    await goto()
    await page.locator('#unkeyed').getByRole('heading', { name: SIDE_A, exact: true }).waitFor()
    await page.getByRole('link', { name: 'Go to b' }).click()
    await page.locator('#unkeyed').getByRole('heading', { name: SIDE_B, exact: true }).waitFor()
    expect(await page.evaluate(() => (window as any).__transitions)).toEqual([`leave ${SIDE_A}`, `enter ${SIDE_B}`])

    await close()
  }, 120_000)

  it('renders nothing in a view without fallback on a path without a page', async () => {
    const { page, goto, close } = await open('/b')

    await goto()
    await mainHeading(page, '/b').waitFor()
    expect(await page.locator('#post').innerHTML()).toBe('<!---->')

    await close()
  }, 120_000)

  it('holds the navigation to a page for the async setup of a parallel page inside it', async () => {
    const { page, goto, close } = await open('/a')

    await goto()
    await page.getByRole('link', { name: 'Go to hostpage' }).click()
    // the view of the app, and the view in the page
    await gateWaiting(page, 'side', 2)
    expect(await page.locator('#main h1').textContent()).toBe('main /a')
    expect(await page.locator('#side').textContent()).toBe('')

    await openGate(page, 'side')
    await heading(page, 'main hostpage').waitFor()

    await close()
  }, 120_000)
})
