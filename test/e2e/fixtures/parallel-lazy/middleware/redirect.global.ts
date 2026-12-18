// a first-load redirect, like an auth check or a landing page redirect
export default defineNuxtRouteMiddleware((to) => {
  if (to.path === '/old')
    return navigateTo('/b')
})
