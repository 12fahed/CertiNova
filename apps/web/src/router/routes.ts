import type { RouteRecordRaw } from 'vue-router'
import AuthLayout from '@/layouts/AuthLayout.vue'
import FocusLayout from '@/layouts/FocusLayout.vue'
import ProjectLayout from '@/layouts/ProjectLayout.vue'
import SidebarLayout from '@/layouts/SidebarLayout.vue'
import HomePage from '@/pages/HomePage.vue'
import './meta.ts'

export const routes: RouteRecordRaw[] = [
  {
    path: '/',
    component: SidebarLayout,
    children: [
      { path: '', name: 'home', component: HomePage, meta: { title: 'Projects' } },
      { path: 'folders/:folderId', name: 'folder', component: HomePage, meta: { title: 'Folder' } },
      {
        path: 'settings',
        name: 'settings',
        component: () => import('@/pages/SettingsPage.vue'),
        meta: { title: 'Settings' },
      },
      {
        path: 'your-data',
        name: 'your-data',
        component: () => import('@/pages/YourDataPage.vue'),
        meta: { title: 'Your data' },
      },
      {
        path: 'members',
        name: 'members',
        component: () => import('@/pages/MembersPage.vue'),
        meta: { title: 'Members', accounts: true },
      },
      {
        path: 'signing',
        name: 'signing',
        component: () => import('@/pages/SigningPage.vue'),
        meta: { title: 'Signing', accounts: true },
      },
    ],
  },
  {
    // Sign-in and invites: no sidebar. Only in builds with accounts.
    path: '/',
    component: AuthLayout,
    meta: { accounts: true },
    children: [
      {
        path: 'sign-in',
        name: 'sign-in',
        component: () => import('@/pages/auth/SignInPage.vue'),
        meta: { title: 'Sign in' },
      },
      {
        path: 'sign-up',
        name: 'sign-up',
        component: () => import('@/pages/auth/SignUpPage.vue'),
        meta: { title: 'Create an account' },
      },
      {
        path: 'forgot-password',
        name: 'forgot-password',
        component: () => import('@/pages/auth/ForgotPasswordPage.vue'),
        meta: { title: 'Reset your password' },
      },
      {
        path: 'auth/reset',
        name: 'reset-password',
        component: () => import('@/pages/auth/ResetPasswordPage.vue'),
        meta: { title: 'Choose a new password' },
      },
      {
        path: 'auth/callback',
        name: 'auth-callback',
        component: () => import('@/pages/auth/AuthCallbackPage.vue'),
        meta: { title: 'Signing in' },
      },
      {
        // The token is in the fragment: /invite#<token>.
        path: 'invite',
        name: 'invite',
        component: () => import('@/pages/auth/InvitePage.vue'),
        meta: { title: 'Team invite' },
      },
    ],
  },
  {
    path: '/projects/:projectId',
    component: ProjectLayout,
    children: [
      {
        path: '',
        name: 'project',
        component: () => import('@/pages/project/ProjectOverviewPage.vue'),
        meta: { title: 'Project' },
      },
      {
        path: 'share',
        name: 'project-share',
        component: () => import('@/pages/project/ProjectSharePage.vue'),
        meta: { title: 'Share', step: 'share' },
      },
    ],
  },
  {
    // Focus screens: no sidebar; leaving asks first when the screen has work at stake.
    path: '/projects/:projectId',
    component: FocusLayout,
    children: [
      {
        // Opens the most recent design, or the new-design dialog when there is none.
        path: 'design',
        name: 'project-design',
        component: () => import('@/pages/project/DesignEntryPage.vue'),
        meta: { title: 'Design studio', step: 'design' },
      },
      {
        path: 'designs/:designId',
        name: 'design-studio',
        component: () => import('@/pages/project/DesignStudioPage.vue'),
        meta: { title: 'Design studio', step: 'design' },
      },
      {
        // Opens the most recent list, or the new-list dialog when there is none.
        path: 'recipients',
        name: 'project-recipients',
        component: () => import('@/pages/project/RecipientsPage.vue'),
        meta: { title: 'Recipients', step: 'recipients' },
      },
      {
        path: 'recipients/:listId',
        name: 'recipient-list',
        component: () => import('@/pages/project/RecipientListPage.vue'),
        meta: { title: 'Recipients', step: 'recipients' },
      },
      {
        path: 'issue',
        name: 'project-issue',
        component: () => import('@/pages/project/IssuePage.vue'),
        meta: { title: 'Issue', step: 'issue' },
      },
    ],
  },
  {
    path: '/:pathMatch(.*)*',
    name: 'not-found',
    component: () => import('@/pages/NotFoundPage.vue'),
    meta: { title: 'Page not found' },
  },
]
