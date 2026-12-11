import { Minus, Plus } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { useSettings } from '@/db/hooks'
import { Link } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '@/db/db'
import { updateExercise, updateSettings } from '@/db/repo'
import { PART_IDS } from '@/domain/parts'
import { MIN_REST_SEC } from '@/domain/rest'
import type { PartId, Settings } from '@/domain/types'
import { BackupManager } from './BackupManager'
import { BodyMetricManager } from './BodyMetricManager'
import { DietTargetManager } from './DietTargetManager'
import { DriveManager } from './DriveManager'
import { ExerciseManager } from './ExerciseManager'
import { MyFoodManager } from './MyFoodManager'
import { RoutineManager } from './RoutineManager'
import { Segmented } from './Segmented'
import { StretchManager } from './StretchManager'

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="flex flex-col">
      <h2 className="mb-1 text-xs font-semibold text-muted-foreground">{title}</h2>
      {children}
    </section>
  )
}

function Line({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-h-14 items-center justify-between gap-3 border-b text-sm">
      <span>{label}</span>
      {children}
    </div>
  )
}

function PartRow({ part, settings }: { part: PartId; settings: Settings }) {
  const saved = settings.partNames[part]
  const [name, setName] = useState(saved)
  const [synced, setSynced] = useState(saved)
  if (saved !== synced) {
    setSynced(saved)
    setName(saved)
  }
  return (
    <div className="flex min-h-14 items-center gap-2 border-b">
      <input
        type="color"
        aria-label={`${saved} 색`}
        value={settings.partColors[part]}
        onChange={e => void updateSettings({ partColors: { ...settings.partColors, [part]: e.target.value } })}
        className="size-11 shrink-0 rounded-lg border bg-transparent p-1"
      />
      <Input
        aria-label={`${saved} 이름`}
        value={name}
        onChange={e => setName(e.target.value)}
        onBlur={() => {
          const next = name.trim()
          if (next && next !== saved) void updateSettings({ partNames: { ...settings.partNames, [part]: next } })
          else setName(saved)
        }}
        className="h-11"
      />
    </div>
  )
}

const stepButton = 'grid size-11 place-items-center rounded-lg bg-muted'

export function SettingsPage() {
  const settings = useSettings()
  const stepMill = useLiveQuery(() => db.exercises.get('cardio-stepmill'), [])
  const setRest = (sec: number) => void updateSettings({ restDefaultSec: Math.max(MIN_REST_SEC, sec) })

  return (
    <div className="flex flex-col gap-6 p-4">
      <h1 className="text-xl font-bold">설정</h1>

      <Group title="백업">
        <BackupManager />
      </Group>

      <Group title="구글 드라이브 자동 백업">
        <DriveManager />
      </Group>

      <Group title="쉬는 시간">
        <Line label="기본 쉬는 시간">
          <span className="flex items-center gap-2">
            <button type="button" aria-label="기본 쉬는 시간 줄이기" className={stepButton} onClick={() => setRest(settings.restDefaultSec - 10)}>
              <Minus className="size-4" aria-hidden />
            </button>
            <b className="num w-14 text-center">{settings.restDefaultSec}초</b>
            <button type="button" aria-label="기본 쉬는 시간 늘리기" className={stepButton} onClick={() => setRest(settings.restDefaultSec + 10)}>
              <Plus className="size-4" aria-hidden />
            </button>
          </span>
        </Line>
        <p className="pt-2 text-xs text-muted-foreground">종목별 쉬는 시간은 운동 중 화면에서 바꾸면 그 종목에 저장됩니다.</p>
      </Group>

      <Group title="알람">
        <Line label="끝나면 소리">
          <Switch aria-label="끝나면 소리" checked={settings.sound} onCheckedChange={sound => void updateSettings({ sound })} />
        </Line>
        <Line label="끝나면 진동">
          <Switch aria-label="끝나면 진동" checked={settings.vibrate} onCheckedChange={vibrate => void updateSettings({ vibrate })} />
        </Line>
      </Group>

      <Group title="무게">
        <Line label="± 한 번에 바뀌는 무게 (kg)">
          <Segmented
            label="무게 증감 단위"
            value={settings.weightStep}
            options={[{ value: 1, label: '1' }, { value: 2.5, label: '2.5' }, { value: 5, label: '5' }]}
            onChange={weightStep => void updateSettings({ weightStep })}
          />
        </Line>
      </Group>

      <Group title="유산소">
        <Line label="스텝밀 거리 단위">
          <Segmented
            label="스텝밀 거리 단위"
            value={stepMill?.distanceUnit ?? 'km'}
            options={[{ value: 'km', label: 'km' }, { value: '층', label: '층' }]}
            onChange={distanceUnit => void updateExercise('cardio-stepmill', { distanceUnit })}
          />
        </Line>
      </Group>

      <Group title="자세 분석">
        <Link to="/form" className="flex h-12 items-center rounded-xl bg-card px-4 text-sm font-semibold">
          영상으로 자세 분석 (스쿼트·데드리프트·벤치·오버헤드프레스)
        </Link>
      </Group>

      <Group title="운동 종목">
        <ExerciseManager settings={settings} />
      </Group>

      <Group title="루틴 관리">
        <RoutineManager settings={settings} />
      </Group>

      <Group title="스트레칭">
        <StretchManager settings={settings} />
      </Group>

      <Group title="식단 목표">
        <DietTargetManager />
      </Group>

      <Group title="내 음식">
        <MyFoodManager />
      </Group>

      <Group title="신체 항목">
        <BodyMetricManager />
      </Group>

      <Group title="부위 이름과 색">
        {PART_IDS.map(p => <PartRow key={p} part={p} settings={settings} />)}
      </Group>

      <Group title="화면">
        <Line label="테마">
          <Segmented
            label="테마"
            value={settings.theme}
            options={[{ value: 'system', label: '기기 설정' }, { value: 'light', label: '밝게' }, { value: 'dark', label: '어둡게' }]}
            onChange={theme => void updateSettings({ theme })}
          />
        </Line>
        <Line label="한 주 시작">
          <Segmented
            label="한 주 시작"
            value={settings.weekStart}
            options={[{ value: 1, label: '월요일' }, { value: 0, label: '일요일' }]}
            onChange={weekStart => void updateSettings({ weekStart })}
          />
        </Line>
      </Group>

      <p className="text-xs text-muted-foreground">
        음식 영양 정보: 식품의약품안전처 전국통합식품영양성분정보 표준데이터 (공공데이터포털). 운동 종목·스트레칭: free-exercise-db.
      </p>
    </div>
  )
}
