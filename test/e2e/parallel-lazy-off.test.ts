import { fileURLToPath } from 'node:url'
import { setup } from '@nuxt/test-utils/e2e'
import { describe, expect, it } from 'vitest'
import { atSetup, emptyAtMount, FIRST_LOADS, heading, mainHeading, open, SIDE_A, SIDE_A_WALK, sidePageLoaded, snapshot, viewHeadings, walkSideA } from './utils/parallel-lazy'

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
})
