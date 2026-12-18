// navigations an app makes while it starts, chosen by the query of the first url
export default defineNuxtPlugin(async (nuxtApp) => {
  const query = new URLSearchParams(location.search)

  // the app moves the side router itself and waits for it
  if (query.has('takeover'))
    await useParallelRouter('side')!.push('/b')

  // Nuxt creates the app only once the first navigation of the side router has settled
  if (query.has('slow-start'))
    await useParallelRouter('side')!.isReady().catch(() => {})

  if (query.has('before-mount')) {
    const router = useRouter()
    nuxtApp.hook('app:beforeMount', async () => {
      await router.push('/b')
    })
  }
})
