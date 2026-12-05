import { createRouter, createWebHistory, type Router, type RouteRecordRaw } from 'vue-router'

import { useAuthStore } from '@/stores/auth'

declare module 'vue-router' {
  interface RouteMeta {
    // Only for a signed-in user; anyone else goes to sign-in.
    requiresAuth?: boolean
    // Only for a signed-out user; a signed-in one goes home.
    guestOnly?: boolean
  }
}

// History mode: the host's single-page-app fallback serves index.html for these paths (record 0002).
export const routes: RouteRecordRaw[] = [
  {
    path: '/',
    name: 'home',
    component: () => import('@/views/HomeView.vue'),
    meta: { requiresAuth: true },
  },
  // An agent opens a ticket (frontend#33). "new" isn't digits, so it never matches the route below.
  {
    path: '/tickets/new',
    name: 'new-ticket',
    component: () => import('@/views/NewTicketView.vue'),
    meta: { requiresAuth: true },
  },
  // One ticket and its conversation. Digits only: any other id falls through to the redirect home.
  {
    path: '/tickets/:id(\\d+)',
    name: 'ticket',
    component: () => import('@/views/TicketView.vue'),
    meta: { requiresAuth: true },
  },
  // The company's people and, for admins, invitations (frontend#34).
  {
    path: '/team',
    name: 'team',
    component: () => import('@/views/TeamView.vue'),
    meta: { requiresAuth: true },
  },
  // One person's signed-in sessions, for admins (frontend#36). Digits only, like a ticket's id.
  {
    path: '/team/:userId(\\d+)/sessions',
    name: 'user-sessions',
    component: () => import('@/views/UserSessionsView.vue'),
    meta: { requiresAuth: true },
  },
  {
    path: '/sign-in',
    name: 'sign-in',
    component: () => import('@/views/SignInView.vue'),
    meta: { guestOnly: true },
  },
  {
    path: '/sign-up',
    name: 'sign-up',
    component: () => import('@/views/SignUpView.vue'),
    meta: { guestOnly: true },
  },
  {
    path: '/forgot-password',
    name: 'forgot-password',
    component: () => import('@/views/ForgotPasswordView.vue'),
    meta: { guestOnly: true },
  },
  // The emailed link (API repo record 0005). Open to anyone, so a link opened in a signed-in tab
  // isn't swallowed by the redirect home.
  {
    path: '/reset-password',
    name: 'reset-password',
    component: () => import('@/views/ResetPasswordView.vue'),
  },
  // The emailed invitation link (API repo api#57). Open to anyone, like the reset link: the person
  // invited is signed out, but the link may be opened in a tab signed in as someone else.
  {
    path: '/accept-invitation',
    name: 'accept-invitation',
    component: () => import('@/views/AcceptInvitationView.vue'),
  },
  { path: '/:pathMatch(.*)*', redirect: { name: 'home' } },
]

// Asks the API once, on the first navigation, whether the browser is signed in. If the API can't
// be reached, the app carries on as signed out; the sign-in form then shows the error.
export function addAuthGuard(router: Router): void {
  router.beforeEach(async (to) => {
    const auth = useAuthStore()
    if (!auth.checked) {
      await auth.fetchSession().catch(() => undefined)
    }
    if (to.meta.requiresAuth && !auth.signedIn) {
      return { name: 'sign-in' }
    }
    if (to.meta.guestOnly && auth.signedIn) {
      return { name: 'home' }
    }
  })
}

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes,
})
addAuthGuard(router)

export default router
