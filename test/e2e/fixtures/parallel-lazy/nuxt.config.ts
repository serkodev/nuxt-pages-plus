import { fileURLToPath } from 'node:url'

export default defineNuxtConfig({
  modules: ['../../../../src/module'],
  ssr: false,
  pagesPlus: {
    parallelPages: {
      side: {
        lazy: true,
      },
      manual: {
        mode: 'manual',
        lazy: true,
      },
      // has no index page, so it has nothing to show on a path it does not match
      bare: {
        lazy: true,
      },
      // has no fallback either, so it navigates to a path it does not match and shows nothing there
      post: {
        sync: 'post',
        fallback: false,
        lazy: true,
      },
    },
  },
  hooks: {
    // a second side route that renders the same page file as /a
    'pages:extend': (pages) => {
      pages.push({
        path: '/@side/copy-a',
        name: 'side-copy-a',
        file: fileURLToPath(new URL('./pages/@side/a.vue', import.meta.url)),
      })
      // a side route that redirects with its route record
      pages.push({ path: '/@side/moved', redirect: '/b' })
    },
  },
})
