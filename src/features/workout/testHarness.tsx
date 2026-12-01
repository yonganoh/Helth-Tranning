import { MemoryRouter } from 'react-router-dom'
import { WorkoutPage } from './WorkoutPage'

/** 테스트용: 운동 화면을 라우터 안에서 그린다 */
export function WorkoutHarness({ at = '/workout' }: { at?: string }) {
  return (
    <MemoryRouter initialEntries={[at]}>
      <WorkoutPage />
    </MemoryRouter>
  )
}
