import { lazy, Suspense } from 'react'
import { createBrowserRouter, type RouteObject } from 'react-router'
import type { Need } from '@/access/permissions'
import { RecordsPage } from '@/features/account/RecordsPage'
import { InitialPasswordPage } from '@/features/auth/InitialPasswordPage'
import { LoginPage } from '@/features/auth/LoginPage'
import { NoCenterPage } from '@/features/auth/NoCenterPage'
import { TemplateFormPage } from '@/features/class-templates/TemplateFormPage'
import { TemplatesPage } from '@/features/class-templates/TemplatesPage'
import { ClassTypesPage } from '@/features/class-types/ClassTypesPage'
import { ClassNewPage } from '@/features/classes/ClassNewPage'
import { SchedulePage } from '@/features/classes/SchedulePage'
import { DashboardPage } from '@/features/dashboard/DashboardPage'
import { HistoryPage } from '@/features/history/HistoryPage'
import { AccountsPage } from '@/features/platform/accounts/AccountsPage'
import { CenterEditPage } from '@/features/platform/centers/CenterEditPage'
import { CenterNewPage } from '@/features/platform/centers/CenterNewPage'
import { CentersPage } from '@/features/platform/centers/CentersPage'
import { MembersPage } from '@/features/members/MembersPage'
import { NoticeEditPage } from '@/features/notices/NoticeEditPage'
import { NoticeFormPage } from '@/features/notices/NoticeFormPage'
import { NoticesPage } from '@/features/notices/NoticesPage'
import { PassDetailPage } from '@/features/passes/PassDetailPage'
import { PassNewPage } from '@/features/passes/PassNewPage'
import { RequestsPage } from '@/features/requests/RequestsPage'
import { BookingRulesPage } from '@/features/settings/BookingRulesPage'
import { CoachesPage } from '@/features/staff/CoachesPage'
import { AllMenuPage } from '@/frame/AllMenuPage'
import { AppFrame } from '@/frame/AppFrame'
import type { ScreenHandle } from '@/frame/use-menu'
import { DeniedPage } from './DeniedPage'
import { CenterGuard, NeedGuard, PlatformGuard } from './guards'
import { NotOpenPage } from './NotOpenPage'
import { RestoreCenter } from './RestoreCenter'
import { SessionGate } from './SessionGate'
import { FrameStopped, GateStopped, ScreenStopped } from './StoppedPage'

/** 아직 만들지 않은 화면. 만든 작업이 진짜 화면으로 바꾸고 menu.ts의 ready를 켠다. */
const notOpen = (name: string) => <NotOpenPage key={name} name={name} />

/** 코치에게 이 권한이 모두 있어야 열리는 화면. head면 최고 관리자 전용이다. */
const need = (needs: Need[], children: RouteObject[]): RouteObject => ({
  element: <NeedGuard needs={needs} />,
  handle: { needs } satisfies ScreenHandle,
  children,
})

/** 변경 처리와 입력 부품의 시험용 화면. 빌드에서는 DEV가 false로 바뀌어 이 줄과 그 파일이 함께 빠진다. */
const TryPage = import.meta.env.DEV
  ? lazy(async () => ({ default: (await import('@/dev/TryPage')).TryPage }))
  : null

/**
 * 라우트 표. 로그인 상태에 맞지 않는 주소는 SessionGate가 먼저 돌려보낸다.
 * 주소는 끝까지 적는다. 앞부분만 가진 줄을 두면 그 주소를 열었을 때 빈 화면이 된다.
 * 화면을 그리다 멈추면 그 줄이나 바깥의 가장 가까운 errorElement가 나온다. AppFrame 바로 안의 줄에는 ScreenStopped를 두어 틀을 남긴다.
 */
export const router = createBrowserRouter([
  {
    element: <SessionGate />,
    errorElement: <GateStopped />,
    children: [
      { path: '/login', element: <LoginPage />, errorElement: <FrameStopped /> },
      { path: '/initial-password', element: <InitialPasswordPage />, errorElement: <FrameStopped /> },
      { path: '/no-center', element: <NoCenterPage />, errorElement: <FrameStopped /> },
      {
        element: (
          <RestoreCenter>
            <AppFrame />
          </RestoreCenter>
        ),
        errorElement: <FrameStopped />,
        children: [
          {
            element: <PlatformGuard />,
            errorElement: <ScreenStopped />,
            children: [
              { path: '/platform/centers', element: <CentersPage /> },
              { path: '/platform/centers/new', element: <CenterNewPage /> },
              { path: '/platform/centers/:centerId', element: <CentersPage /> },
              { path: '/platform/centers/:centerId/edit', element: <CenterEditPage /> },
              { path: '/platform/accounts', element: <AccountsPage /> },
              { path: '/platform/accounts/new', element: <AccountsPage creating /> },
              { path: '/platform/accounts/:accountId', element: <AccountsPage /> },
              { path: '/platform/terms', element: notOpen('약관 게시') },
              { path: '/platform/app-version', element: notOpen('앱 버전') },
              { path: '/platform/more', element: <AllMenuPage /> },
              { path: '/account/records', element: <RecordsPage /> },
            ],
          },
          {
            element: <CenterGuard />,
            errorElement: <ScreenStopped />,
            children: [
              { path: '/centers/:centerId/more', element: <AllMenuPage /> },
              { path: '/centers/:centerId/dashboard', element: <DashboardPage /> },
              need(['application_manage'], [
                { path: '/centers/:centerId/requests', element: <RequestsPage /> },
                { path: '/centers/:centerId/requests/:joinRequestId', element: <RequestsPage /> },
              ]),
              need(['member_read'], [
                { path: '/centers/:centerId/members', element: <MembersPage /> },
                { path: '/centers/:centerId/members/:centerMemberId', element: <MembersPage /> },
              ]),
              need(['pass_manage'], [
                { path: '/centers/:centerId/members/:centerMemberId/passes/new', element: <PassNewPage /> },
              ]),
              need(['member_read', 'pass_read'], [
                { path: '/centers/:centerId/members/:centerMemberId/passes/:passId', element: <PassDetailPage /> },
              ]),
              need(['schedule_read'], [
                { path: '/centers/:centerId/classes', element: <SchedulePage /> },
                { path: '/centers/:centerId/classes/:classId', element: <SchedulePage /> },
              ]),
              need(['class_manage'], [
                { path: '/centers/:centerId/classes/new', element: <ClassNewPage /> },
                { path: '/centers/:centerId/classes/:classId/edit', element: <SchedulePage editing /> },
                { path: '/centers/:centerId/class-types', element: <ClassTypesPage /> },
                { path: '/centers/:centerId/class-templates', element: <TemplatesPage /> },
                { path: '/centers/:centerId/class-templates/new', element: <TemplateFormPage /> },
                { path: '/centers/:centerId/class-templates/:classTemplateId/edit', element: <TemplateFormPage /> },
              ]),
              need(['notice_read'], [
                { path: '/centers/:centerId/notices', element: <NoticesPage /> },
                { path: '/centers/:centerId/notices/:announcementId', element: <NoticesPage /> },
              ]),
              need(['notice_manage'], [
                { path: '/centers/:centerId/notices/new', element: <NoticeFormPage /> },
                { path: '/centers/:centerId/notices/:announcementId/edit', element: <NoticeEditPage /> },
              ]),
              need(['head'], [
                { path: '/centers/:centerId/settings', element: <BookingRulesPage /> },
                { path: '/centers/:centerId/coaches', element: <CoachesPage /> },
                { path: '/centers/:centerId/coaches/new', element: <CoachesPage creating /> },
                { path: '/centers/:centerId/coaches/:accountId', element: <CoachesPage /> },
              ]),
              need(['history_read'], [{ path: '/centers/:centerId/history', element: <HistoryPage /> }]),
              ...(TryPage
                ? [{ path: '/centers/:centerId/try', element: <Suspense><TryPage /></Suspense> }]
                : []),
            ],
          },
          { path: '*', element: <DeniedPage />, handle: { unknown: true } satisfies ScreenHandle, errorElement: <ScreenStopped /> },
        ],
      },
    ],
  },
])
