import { useEffect, useState } from 'react'

type Apply = () => void
let pending: Apply | null = null
const listeners = new Set<(apply: Apply) => void>()

/** 서비스 워커가 새 버전을 받아 두었을 때 부른다 (src/main.tsx) */
export function announceUpdate(apply: Apply) {
  pending = apply
  listeners.forEach(l => l(apply))
}

/** 새 버전이 있으면 화면 위에 알리고, 누르면 바로 바꾼다. 쓰던 기록은 폰에 저장돼 있어 그대로 남는다 */
export function UpdateBanner() {
  const [apply, setApply] = useState<Apply | null>(() => pending)
  useEffect(() => {
    const l = (a: Apply) => setApply(() => a)
    listeners.add(l)
    return () => void listeners.delete(l)
  }, [])
  if (!apply) return null
  return (
    <div role="status" className="flex items-center justify-between gap-3 bg-primary px-4 py-2 text-sm text-primary-foreground">
      <span>새 버전이 있습니다.</span>
      <button type="button" onClick={apply} className="h-10 shrink-0 rounded-md border border-current px-3 font-semibold">
        지금 새로 고치기
      </button>
    </div>
  )
}
