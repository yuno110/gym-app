import { QueryClientProvider } from '@tanstack/react-query'
import { RouterProvider } from 'react-router/dom'
import { queryClient } from '@/lib/query'
import { RestoredCheck } from './RestoredCheck'
import { router } from './routes'

/** 주지 않으면 라우터가 오류의 원문을 콘솔에 남긴다. 남기는 것은 main.tsx의 logCrash가 한 번만 한다. */
const leaveToReact = () => {}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} onError={leaveToReact} />
      <RestoredCheck />
    </QueryClientProvider>
  )
}
