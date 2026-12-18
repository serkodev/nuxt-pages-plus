import type { Page } from 'playwright-core'
import { fileURLToPath } from 'node:url'
import { setup, url } from '@nuxt/test-utils/e2e'
import { describe, expect, it } from 'vitest'
import { atSetup, BARE_A, FIRST_LOADS, gateWaiting, guardLog, heading, lateIsReady, LOAD_ERROR, mainHeading, navigate, open, openGate, POST_A, readySettled, settle, SIDE_A, SIDE_A_WALK, SIDE_ASYNCMAIN, SIDE_B, SIDE_CACHED_ONE, SIDE_CACHED_TWO, SIDE_HOSTPAGE, SIDE_ITEM, SIDE_NEST, SIDE_NESTED_CHILD, SIDE_PARTS, SIDE_SECRET, sidePageLoaded, snapshot, viewHeadings, vueErrors, walkSideA, watchReady } from './utils/parallel-lazy'

describe('parallel-lazy fixture', async () => {
  await setup({
    rootDir: fileURLToPath(new URL('./fixtures/parallel-lazy', import.meta.url)),
    browser: true,
    setupTimeout: 600_000,
  })

  function viewHeading(page: Page, view: string, name: string) {
    return page.locator(`#${view}`).getByRole('heading', { name, exact: true })
  }

  function viewText(page: Page, view: string) {
    return page.locator(`#${view}`).textContent()
  }

  it('paints the app while the first parallel page loads, then shows the page', async () => {
    const { page, chunks, errors, goto, close } = await open('/a')
    const release = chunks.hold(SIDE_A)

    await goto()
    await mainHeading(page, '/a').waitFor()
    expect(await viewText(page, 'side')).toBe('')
    expect(await page.evaluate(() => (window as any).useNuxtApp().$parallelRouters.side.lazy)).toBe(true)

    release()
    await viewHeading(page, 'side', SIDE_A).waitFor()
    expect(chunks.requests(SIDE_A)).toBe(1)
    expect(errors).toEqual([])

    await close()
  }, 120_000)

  describe.each(FIRST_LOADS)('on $name', ({ path, router, page: firstPage, loaded }) => {
    it('gives app setup the start location, and the first page once it has loaded', async () => {
      const { page, chunks, goto, close } = await open(path)
      const release = firstPage ? chunks.hold(firstPage) : () => {}

      await goto()
      await mainHeading(page, path).waitFor()
      expect((await atSetup(page))[router]).toEqual({ path: '/', title: null, matched: 0, fallback: loaded.fallback, isReady: 'pending' })

      release()
      if (firstPage)
        await viewHeading(page, router, firstPage).waitFor()
      expect((await snapshot(page))[router]).toEqual(loaded)

      await close()
    }, 120_000)
  })

  it('does not wait on its first navigation for a router that had nothing to show at startup', async () => {
    const { page, chunks, goto, close } = await open('/b')
    await goto()
    await viewHeading(page, 'side', SIDE_B).waitFor()

    const release = chunks.hold(BARE_A)
    await page.getByRole('link', { name: 'Go to a', exact: true }).click()
    await mainHeading(page, '/a').waitFor()
    expect(await viewText(page, 'bare')).toBe('')

    release()
    await viewHeading(page, 'bare', BARE_A).waitFor()

    await close()
  }, 120_000)

  it('settles `isReady()` once for an effect that waits for it before the first page', async () => {
    const { page, goto, close } = await open('/b')
    await goto()
    await viewHeading(page, 'side', SIDE_B).waitFor()
    await watchReady(page, 'bare')

    await page.getByRole('link', { name: 'Go to a', exact: true }).click()
    await viewHeading(page, 'bare', BARE_A).waitFor()
    await settle(page)
    expect(await readySettled(page)).toBe(1)

    await page.getByRole('link', { name: 'Go to a again' }).click()
    await expect.poll(async () => (await snapshot(page)).bare.path).toBe('/a?again')
    await settle(page)
    expect(await readySettled(page)).toBe(1)

    await close()
  }, 120_000)

  describe('navigations while the app starts', () => {
    it.each([
      ['a global middleware', '/old'],
      ['`await navigateTo()` in the setup of a page', '/gate'],
      ['an `app:beforeMount` hook', '/a?before-mount'],
    ])('paint a first load redirected by %s without waiting for the side page', async (_, path) => {
      const { page, chunks, goto, close } = await open(path)
      const release = chunks.hold(SIDE_B)

      await goto()
      await mainHeading(page, '/b').waitFor()
      await page.waitForURL(url('/b'))
      expect(await viewHeading(page, 'side', SIDE_B).count()).toBe(0)

      release()
      await viewHeading(page, 'side', SIDE_B).waitFor()

      await close()
    }, 120_000)

    it('change the main page at once on a click after the paint, and the view ends on the clicked page', async () => {
      const { page, chunks, goto, close } = await open('/a')
      const release = chunks.hold(SIDE_A)

      await goto()
      await mainHeading(page, '/a').waitFor()
      await page.getByRole('link', { name: 'Go to b' }).click()
      await mainHeading(page, '/b').waitFor()
      await viewHeading(page, 'side', SIDE_B).waitFor()

      release()
      await sidePageLoaded(page, '/a')
      expect(await viewHeadings(page, 'side')).toEqual([SIDE_B])
      expect((await snapshot(page)).side.path).toBe('/b')

      await close()
    }, 120_000)

    it('end where lazy off ends when the app moves the parallel router itself, and the module then asks for the earlier place', async () => {
      const { page, chunks, goto, close } = await open('/a?takeover')
      const release = chunks.hold(SIDE_A)

      await goto()
      await mainHeading(page, '/a').waitFor()
      // the app waited for its own push before setup
      expect((await atSetup(page)).side.path).toBe('/b')

      release()
      await sidePageLoaded(page, '/a')
      expect(await viewHeadings(page, 'side')).toEqual([SIDE_A])
      expect((await snapshot(page)).side.path).toBe('/a?takeover')

      await close()
    }, 120_000)
  })

  it('waits for the side page on a navigation after the router has started, as with lazy off', async () => {
    const { page, chunks, goto, close } = await open('/a')
    await goto()
    await viewHeading(page, 'side', SIDE_A).waitFor()

    const release = chunks.hold(SIDE_B)
    const requested = chunks.requested(SIDE_B)
    await page.getByRole('link', { name: 'Go to b' }).click()
    await requested
    expect(await page.locator('#main h1').textContent()).toBe('main /a')

    release()
    await page.waitForURL(url('/b'))
    await mainHeading(page, '/b').waitFor()
    await viewHeading(page, 'side', SIDE_B).waitFor()

    await close()
  }, 120_000)

  describe('guards', () => {
    it('run a guard of the parallel router that redirects before the page it redirects away from is requested', async () => {
      const { page, chunks, goto, close } = await open('/a')
      const release = chunks.hold(SIDE_A)

      await goto()
      await mainHeading(page, '/a').waitFor()
      await page.getByRole('link', { name: 'Go to secret' }).click()
      await mainHeading(page, '/secret').waitFor()
      await viewHeading(page, 'side', SIDE_B).waitFor()
      expect(chunks.requests(SIDE_SECRET)).toBe(0)
      expect((await guardLog(page)).filter(entry => entry.startsWith('beforeEach'))).toEqual(['beforeEach /secret', 'beforeEach /b'])

      release()
      await close()
    }, 120_000)

    it('run once each on the first navigation', async () => {
      const { page, chunks, goto, close } = await open('/a')
      const release = chunks.hold(SIDE_A)

      await goto()
      await mainHeading(page, '/a').waitFor()
      release()
      await viewHeading(page, 'side', SIDE_A).waitFor()
      // the fixture registers its global guards after the first navigation has passed `beforeEach`
      expect((await guardLog(page)).filter(entry => !entry.startsWith('beforeEach'))).toEqual(['beforeRouteEnter /a', 'beforeResolve /a', 'afterEach /a'])

      await close()
    }, 120_000)

    it('run once each on a first navigation that a route record redirects', async () => {
      const { page, chunks, goto, close } = await open('/moved')
      const release = chunks.hold(SIDE_B)

      await goto()
      await mainHeading(page, '/moved').waitFor()
      release()
      await viewHeading(page, 'side', SIDE_B).waitFor()
      expect((await guardLog(page)).filter(entry => !entry.startsWith('beforeEach'))).toEqual(['beforeResolve /b', 'afterEach /b'])

      await close()
    }, 120_000)

    it('of a first page that arrives after the paint run as with lazy off', async () => {
      const { page, chunks, goto, close } = await open('/a')
      const release = chunks.hold(SIDE_A)

      await goto()
      await mainHeading(page, '/a').waitFor()
      release()
      expect(await walkSideA(page)).toEqual(SIDE_A_WALK)

      await close()
    }, 120_000)
  })

  describe('a first page that arrives after the paint', () => {
    it('stays cached in a KeepAlive keyed by route path', async () => {
      const { page, chunks, goto, close } = await open('/cached/one')
      const release = chunks.hold(SIDE_CACHED_ONE)

      await goto()
      await mainHeading(page, '/cached/one').waitFor()
      release()
      await heading(page, SIDE_CACHED_ONE).waitFor()
      await page.locator('#one-draft').fill('unsaved')

      await navigate(page, '/cached/two')
      await heading(page, SIDE_CACHED_TWO).waitFor()
      await navigate(page, '/cached/one')
      await heading(page, SIDE_CACHED_ONE).waitFor()
      expect(await page.locator('#one-draft').inputValue()).toBe('unsaved')

      await close()
    }, 120_000)

    it('shows its parent page only once it has loaded too', async () => {
      const { page, chunks, goto, close } = await open('/nest/child')
      const release = chunks.hold(SIDE_NESTED_CHILD)

      await goto()
      await mainHeading(page, '/nest/child').waitFor()
      await sidePageLoaded(page, '/nest')
      expect(await viewText(page, 'side')).toBe('')

      release()
      await heading(page, SIDE_NESTED_CHILD).waitFor()
      expect(await viewText(page, 'side')).toContain(SIDE_NEST)

      await close()
    }, 120_000)

    it('hands a template ref the API it exposes', async () => {
      const { page, chunks, goto, close } = await open('/nest/child')
      const release = chunks.hold(SIDE_NESTED_CHILD)

      await goto()
      await mainHeading(page, '/nest/child').waitFor()
      release()
      await heading(page, SIDE_NESTED_CHILD).waitFor()
      await page.locator('#child-draft').fill('unsaved')
      await page.getByRole('button', { name: 'Read child' }).click()
      expect(await page.locator('#observed').textContent()).toBe('unsaved')

      await close()
    }, 120_000)

    it('keeps its instance when the router moves to another route of the same page file', async () => {
      const { page, chunks, goto, close } = await open('/a')
      const release = chunks.hold(SIDE_A)

      await goto()
      await mainHeading(page, '/a').waitFor()
      release()
      await heading(page, SIDE_A).waitFor()
      await page.locator('#a-draft').fill('unsaved')

      await navigate(page, '/copy-a')
      expect((await snapshot(page)).side.path).toBe('/copy-a')
      expect(await viewHeadings(page, 'side')).toEqual([SIDE_A])
      expect(await page.locator('#a-draft').inputValue()).toBe('unsaved')

      await close()
    }, 120_000)
  })

  describe('the page of a lazy view', () => {
    it('renders inside a wrapper div', async () => {
      const { page, goto, close } = await open('/b')

      await goto()
      await viewHeading(page, 'side', SIDE_B).waitFor()
      expect(await page.locator('#side > div > h2').textContent()).toBe(SIDE_B)

      await close()
    }, 120_000)

    it('does not hold the first paint for its async setup when the main page has an async setup of its own', async () => {
      const { page, goto, close } = await open('/asyncmain')

      await goto()
      await gateWaiting(page, 'side')
      await gateWaiting(page, 'main')
      await openGate(page, 'main')
      await heading(page, 'main asyncmain').waitFor({ timeout: 10_000 })
      expect(await viewText(page, 'side')).toBe('')

      await openGate(page, 'side')
      await viewHeading(page, 'side', SIDE_ASYNCMAIN).waitFor()

      await close()
    }, 120_000)

    it('does not hold a later main navigation for its async setup when its chunk arrives during that navigation', async () => {
      const { page, chunks, goto, close } = await open('/hostpage')
      const release = chunks.hold(SIDE_HOSTPAGE)

      await goto()
      await heading(page, 'main hostpage').waitFor()
      await page.getByRole('link', { name: 'Go to slowmain' }).click()
      await gateWaiting(page, 'main')
      release()
      // the view in the page that the navigation leaves, and the view of the app
      await gateWaiting(page, 'side', 2)
      await openGate(page, 'main')
      await heading(page, 'main slowmain').waitFor({ timeout: 10_000 })

      await openGate(page, 'side')
      await viewHeading(page, 'side', SIDE_HOSTPAGE).waitFor()

      await close()
    }, 120_000)

    it('shows once the async components in it have loaded', async () => {
      const { page, goto, close } = await open('/parts')

      await goto()
      await gateWaiting(page, 'part')
      await mainHeading(page, '/parts').waitFor()
      expect(await viewText(page, 'side')).toBe('')

      await openGate(page, 'part')
      await viewHeading(page, 'side', SIDE_PARTS).waitFor()
      expect(await viewText(page, 'side')).toBe(`${SIDE_PARTS}part body`)

      await close()
    }, 120_000)

    it('has no wrapper on a path without a page, as with lazy off', async () => {
      const { page, goto, close } = await open('/b')

      await goto()
      await mainHeading(page, '/b').waitFor()
      await expect.poll(async () => (await snapshot(page)).post.path).toBe('/b')
      await settle(page)
      expect(await page.locator('#post').innerHTML()).toBe('<!---->')

      await close()
    }, 120_000)

    it('is empty, as with lazy off, while the async setup of the page it navigates to runs', async () => {
      const { page, goto, close } = await open('/a')

      await goto()
      await viewHeading(page, 'side', SIDE_A).waitFor()
      await page.getByRole('link', { name: 'Go to hostpage' }).click()
      // the view of the app, and the view in the page
      await gateWaiting(page, 'side', 2)
      await heading(page, 'main hostpage').waitFor()
      expect(await viewText(page, 'side')).toBe('')

      await openGate(page, 'side')
      await viewHeading(page, 'side', SIDE_HOSTPAGE).waitFor()

      await close()
    }, 120_000)

    it('does not hold the navigation to the page that contains the view for its async setup', async () => {
      const { page, goto, close } = await open('/a')

      await goto()
      await viewHeading(page, 'side', SIDE_A).waitFor()
      await page.getByRole('link', { name: 'Go to hostpage' }).click()
      // the view of the app, and the view in the page
      await gateWaiting(page, 'side', 2)
      await heading(page, 'main hostpage').waitFor({ timeout: 10_000 })
      expect(await viewText(page, 'inpage')).toBe('')

      await openGate(page, 'side')
      await viewHeading(page, 'inpage', SIDE_HOSTPAGE).waitFor()

      await close()
    }, 120_000)

    it('runs the hooks of an unkeyed `<Transition>` around the view when the first page arrives and when the page changes', async () => {
      const { page, chunks, goto, close } = await open('/a?unkeyed')
      const release = chunks.hold(SIDE_A)

      await goto()
      await mainHeading(page, '/a').waitFor()
      release()
      await viewHeading(page, 'unkeyed', SIDE_A).waitFor()
      await page.getByRole('link', { name: 'Go to b' }).click()
      await viewHeading(page, 'unkeyed', SIDE_B).waitFor()
      expect(await page.evaluate(() => (window as any).__transitions)).toEqual([`enter ${SIDE_A}`, `leave ${SIDE_A}`, `enter ${SIDE_B}`])

      await close()
    }, 120_000)

    it('keeps a `<Transition mode="out-in">` around the view working', async () => {
      const { page, chunks, errors, goto, close } = await open('/a?transition')
      const release = chunks.hold(SIDE_A)

      await goto()
      await mainHeading(page, '/a').waitFor()
      release()
      await viewHeading(page, 'transition', SIDE_A).waitFor()

      await page.getByRole('link', { name: 'Go to b' }).click()
      await expect.poll(() => viewHeadings(page, 'transition')).toEqual([SIDE_B])
      await page.getByRole('link', { name: 'Go to a', exact: true }).click()
      await expect.poll(() => viewHeadings(page, 'transition')).toEqual([SIDE_A])
      expect(errors).toEqual([])

      await close()
    }, 120_000)
  })

  describe('a view with a `route` prop', () => {
    it('shows the page of a route from `router.resolve()` in setup once the page has loaded', async () => {
      const { page, chunks, errors, goto, close } = await open('/a?pin=/b')
      const release = chunks.hold(SIDE_B)

      await goto()
      await mainHeading(page, '/a').waitFor()
      expect(await viewText(page, 'pinned')).toBe('')

      release()
      await viewHeading(page, 'pinned', SIDE_B).waitFor()
      expect(errors).toEqual([])

      await close()
    }, 120_000)

    it('shows the page of a route the app loaded with `loadRouteLocation()`', async () => {
      const { page, chunks, goto, close } = await open('/a?preview')
      const release = chunks.hold(SIDE_A)

      await goto()
      await mainHeading(page, '/a').waitFor()
      await page.getByRole('button', { name: 'Preview b' }).click()
      await viewHeading(page, 'preview', SIDE_B).waitFor()

      release()
      await close()
    }, 120_000)

    it('passes a failed load of its page to Vue\'s error handling', async () => {
      const { page, chunks, goto, close } = await open('/a?pin=/b')
      chunks.fail(SIDE_B)

      await goto()
      await mainHeading(page, '/a').waitFor()
      await expect.poll(() => vueErrors(page)).toEqual([expect.stringContaining(LOAD_ERROR)])
      expect(await viewText(page, 'pinned')).toBe('')
      await viewHeading(page, 'side', SIDE_A).waitFor()

      await close()
    }, 120_000)

    it('never shows a page for the route that setup read from the router', async () => {
      const { page, goto, close } = await open('/a?pin=current')

      await goto()
      await viewHeading(page, 'side', SIDE_A).waitFor()
      expect(await viewText(page, 'pinned')).toBe('')

      await close()
    }, 120_000)
  })

  describe('a first page that fails to load', () => {
    it.each([
      ['the console', '/item/1', false],
      ['the router\'s `onError` listener', '/item/1?onerror', true],
    ])('reports the error to %s, keeps the app running, and shows the page on a later navigation', async (_, path, listener) => {
      const { page, chunks, errors, goto, close } = await open(path)
      chunks.fail(SIDE_ITEM)
      const failed = chunks.answered(SIDE_ITEM)

      await goto()
      await mainHeading(page, '/item/1').waitFor()
      await failed
      await expect.poll(async () => (await snapshot(page)).side.isReady).toBe('rejected')
      await settle(page)
      expect(await viewText(page, 'side')).toBe('')
      expect(await page.evaluate(() => (window as any).__unhandled)).toEqual([])
      expect(errors.filter(error => error.startsWith('pageerror'))).toEqual([])
      const routerErrors = await page.evaluate(() => (window as any).__routerErrors)
      const consoleErrors = errors.filter(error => error.includes(LOAD_ERROR))
      if (listener) {
        expect(routerErrors).toEqual([expect.stringContaining(LOAD_ERROR)])
        expect(consoleErrors).toEqual([])
      } else {
        expect(routerErrors).toBeUndefined()
        expect(consoleErrors).toEqual([expect.stringContaining(LOAD_ERROR)])
      }

      // the network is back; the navigation fails in this document and Nuxt reloads the app at its target
      chunks.recover(SIDE_ITEM)
      await page.evaluate(() => (window as any).__sameDocument = true)
      await page.getByRole('link', { name: 'Go to item 2' }).click()
      await viewHeading(page, 'side', SIDE_ITEM).waitFor()
      expect((await page.locator('#side .item-id').textContent())?.trim()).toBe('2')
      expect(await page.evaluate(() => (window as any).__sameDocument)).toBeUndefined()
      expect(new URL(page.url()).pathname).toBe('/item/2')
      expect(chunks.requests(SIDE_ITEM)).toBe(2)

      await close()
    }, 120_000)

    it('rejects an `isReady()` call made after the failure, until a navigation succeeds', async () => {
      const { page, chunks, goto, close } = await open('/a')
      chunks.fail(SIDE_A)
      const failed = chunks.answered(SIDE_A)

      await goto()
      await mainHeading(page, '/a').waitFor()
      await failed
      await expect.poll(async () => (await snapshot(page)).side.isReady).toBe('rejected')
      expect(await lateIsReady(page)).toBe('rejected')

      // a call made as the route changes already sees the navigation that succeeded
      await page.evaluate(() => (window as any).__watchReadyOnChange('side'))
      await page.getByRole('link', { name: 'Go to b' }).click()
      await viewHeading(page, 'side', SIDE_B).waitFor()
      expect(await page.evaluate(() => (window as any).__readyOnChange)).toBe('resolved')
      expect(await lateIsReady(page)).toBe('resolved')

      await close()
    }, 120_000)

    it('is not asked for again while the app starts, when it failed before Nuxt created the app', async () => {
      const { page, chunks, errors, goto, close } = await open('/item/1?slow-start')
      chunks.fail(SIDE_ITEM)

      await goto()
      await mainHeading(page, '/item/1').waitFor()
      await expect.poll(async () => (await snapshot(page)).side.isReady).toBe('rejected')
      await settle(page)
      expect(errors.filter(error => error.includes(LOAD_ERROR))).toEqual([expect.stringContaining(LOAD_ERROR)])
      expect((await guardLog(page)).filter(entry => entry.includes('/item/1'))).toEqual([])

      await close()
    }, 120_000)

    it('keeps its rejection handled with `sync: \'post\'`', async () => {
      const { page, chunks, errors, goto, close } = await open('/a')
      chunks.fail(POST_A)
      const failed = chunks.answered(POST_A)

      await goto()
      await mainHeading(page, '/a').waitFor()
      await failed
      await expect.poll(async () => (await snapshot(page)).post.isReady).toBe('rejected')
      await settle(page)
      expect(await viewText(page, 'post')).toBe('')
      expect(await page.evaluate(() => (window as any).__unhandled)).toEqual([])
      expect(errors.filter(error => error.startsWith('pageerror'))).toEqual([])

      // nothing fails the global navigation with `sync: 'post'`, so Nuxt does not reload the app
      await page.evaluate(() => (window as any).__sameDocument = true)
      await page.getByRole('link', { name: 'Go to b' }).click()
      await mainHeading(page, '/b').waitFor()
      await page.getByRole('link', { name: 'Go to a', exact: true }).click()
      await mainHeading(page, '/a').waitFor()
      await settle(page)
      expect(await viewText(page, 'post')).toBe('')
      expect(await page.evaluate(() => (window as any).__sameDocument)).toBe(true)

      await close()
    }, 120_000)
  })
})
