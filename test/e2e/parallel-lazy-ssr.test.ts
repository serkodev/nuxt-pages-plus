import { fileURLToPath } from 'node:url'
import { $fetch, createPage, setup, url } from '@nuxt/test-utils/e2e'
import { describe, expect, it } from 'vitest'
import { atSetup, FIRST_LOADS, guardLog, SIDE_A } from './utils/parallel-lazy'

// the parallel-lazy fixture rendered on the server, where `lazy` does not apply
describe('parallel-lazy fixture with ssr', async () => {
  await setup({
    rootDir: fileURLToPath(new URL('./fixtures/parallel-lazy', import.meta.url)),
    browser: true,
    setupTimeout: 600_000,
    nuxtConfig: {
      ssr: true,
    },
  })

  it('renders the first parallel page on the server', async () => {
    const html = await $fetch<string>('/a')
    expect(html).toContain(SIDE_A)
  }, 120_000)

  it('hydrates the first parallel page without a mismatch and gives app setup the loaded route', async () => {
    const page = await createPage()
    const messages: string[] = []
    page.on('console', message => messages.push(message.text()))
    page.on('pageerror', error => messages.push(error.message))

    await page.goto(url('/a'), { waitUntil: 'hydration' })
    await page.locator('#side').getByRole('heading', { name: SIDE_A, exact: true }).waitFor()
    expect(messages.filter(message => /hydration|mismatch/i.test(message))).toEqual([])
    expect((await atSetup(page)).side).toEqual(FIRST_LOADS[0]!.loaded)
    expect(await page.evaluate(() => (window as any).useNuxtApp().$parallelRouters.side.lazy)).toBe(false)
    expect((await guardLog(page)).filter(entry => entry.startsWith('beforeRouteEnter'))).toEqual(['beforeRouteEnter /a'])

    await page.close()
  }, 120_000)
})
