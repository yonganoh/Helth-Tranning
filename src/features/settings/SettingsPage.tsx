import { Minus, Plus } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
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
import { isNative, RestAlarm } from '@/lib/native'
import { alarmStatus, askNotify, notifyRestEnd, notifyState, playBeep, primeAudio, vibrate } from '@/lib/alarm'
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

const NOTIFY_TEXT: Record<string, string> = {
  granted: '허용됨', denied: '차단됨 (휴대폰 설정에서 이 앱의 알림을 허용해야 합니다)', default: '아직 묻지 않음', unsupported: '이 브라우저는 지원하지 않음',
}

/** 앱(APK): 휴대폰 알람으로 5초 뒤 울려 보고, 막힌 권한을 알려 준다 */
function NativeAlarmCheck({ sound, vibrate: vib }: { sound: boolean; vibrate: boolean }) {
  const [lines, setLines] = useState<string[]>([])
  const [pipOff, setPipOff] = useState(false)
  useEffect(() => {
    void RestAlarm.status().then(s => setPipOff(s.pip && !s.pipAllowed)).catch(() => {})
  }, [])
  const test = async () => {
    await RestAlarm.askNotifications().catch(() => null)
    const r = await RestAlarm.schedule({ endAt: Date.now() + 5000, sound, vibrate: vib })
    const s = await RestAlarm.status()
    setPipOff(s.pip && !s.pipAllowed)
    setLines([
      '5초 뒤 울립니다. 화면을 끄거나 홈으로 가 보세요.',
      `알림 권한: ${r.notifications ? '허용' : '꺼짐 (남은 시간 알림이 안 보입니다. 휴대폰 설정 → 앱 → 운동 기록 → 알림)'}`,
      `정확한 알람: ${r.exact ? '허용' : '꺼짐 (조금 늦게 울릴 수 있습니다)'}`,
      `작은 창: ${!s.pip ? '이 휴대폰은 지원하지 않음' : s.pipAllowed ? '허용' : '꺼짐 (아래 버튼 → 화면 속 화면 → 허용)'} · 버전 ${__BUILD__}`,
    ])
  }
  return (
    <>
      <p className="pt-2 text-xs text-muted-foreground">소리는 휴대폰 알람 음량으로, 무음 모드에서도 납니다. 이어폰을 끼고 있으면 이어폰으로(미디어 음량) 나고 음악은 잠깐 작아집니다. 운동 중에 홈이나 다른 앱으로 가면 작은 창이 됩니다.</p>
      <Button variant="outline" className="mt-2 h-11" onClick={() => void test()}>알람 테스트 (5초 뒤)</Button>
      {pipOff && (
        <div role="alert" className="mt-2 flex flex-col gap-2 rounded-xl bg-muted p-3 text-xs">
          <p>작은 창이 꺼져 있어서 다른 앱으로 가도 창이 안 뜹니다. 앱 정보 → 화면 속 화면(PIP) → 허용을 켜 주세요.</p>
          <Button variant="outline" className="h-11" onClick={() => void RestAlarm.openAppSettings().catch(() => {})}>작은 창 허용하러 가기</Button>
        </div>
      )}
      {lines.length > 0 && (
        <ul role="status" className="flex flex-col gap-1 pt-2 text-xs text-muted-foreground">
          {lines.map(line => <li key={line}>{line}</li>)}
        </ul>
      )}
    </>
  )
}

/** 휴대폰 알림으로 알리기와 알람 테스트. 안 울릴 때 무엇이 막혔는지 바로 볼 수 있다 */
function AlarmCheck({ notify }: { notify: boolean }) {
  const [left, setLeft] = useState<number | null>(null)
  const [result, setResult] = useState<string[]>([])
  const [perm, setPerm] = useState(notifyState)

  const setNotify = async (on: boolean) => {
    if (on) {
      const state = await askNotify()
      setPerm(state)
      if (state !== 'granted') return void updateSettings({ notify: false })
    }
    await updateSettings({ notify: on })
  }

  useEffect(() => {
    if (left === null) return
    if (left > 0) {
      const t = setTimeout(() => setLeft(left - 1), 1000)
      return () => clearTimeout(t)
    }
    setLeft(null)
    playBeep()
    vibrate()
    void (async () => {
      const sent = notify ? await notifyRestEnd('알람 테스트', '이 알림이 보이면 알림은 정상입니다.') : false
      const s = alarmStatus()
      setResult([
        `소리: ${s.audio === 'running' ? '울렸습니다. 안 들리면 휴대폰 미디어 음량을 올리세요' : `소리 장치가 막혀 있습니다 (${s.audio})`}`,
        `진동: ${s.vibrate ? '보냈습니다. 안 느껴지면 휴대폰이 무음·방해 금지이거나 진동 세기가 0입니다' : '이 휴대폰 브라우저는 진동을 지원하지 않습니다 (아이폰)'}`,
        `알림: ${notify ? (sent ? '보냈습니다' : `못 보냈습니다 (${NOTIFY_TEXT[s.notify]})`) : '꺼져 있습니다'}`,
        `화면 켜짐 유지: ${s.wakeLock ? '지원' : '지원 안 함'} · 버전 ${__BUILD__}`,
      ])
    })()
  }, [left, notify])

  return (
    <>
      <Line label="휴대폰 알림으로도 알리기">
        <Switch aria-label="휴대폰 알림으로도 알리기" checked={notify && perm === 'granted'} onCheckedChange={on => void setNotify(on)} />
      </Line>
      <p className="text-xs text-muted-foreground">
        화면이 꺼져 있거나 다른 앱을 볼 때도 알림이 뜹니다. 소리와 진동은 휴대폰 알림 설정을 따릅니다. 알림 권한: {NOTIFY_TEXT[perm]}
      </p>
      <Button
        variant="outline"
        className="mt-2 h-11"
        disabled={left !== null}
        onClick={() => {
          primeAudio()
          setResult([])
          setLeft(5)
        }}
      >
        {left === null ? '알람 테스트 (5초 뒤)' : `${left}초 뒤 울립니다`}
      </Button>
      {result.length > 0 && (
        <ul role="status" className="flex flex-col gap-1 pt-2 text-xs text-muted-foreground">
          {result.map(line => <li key={line}>{line}</li>)}
        </ul>
      )}
    </>
  )
}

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
        {isNative ? (
          <p className="text-sm text-muted-foreground">앱에서는 구글 드라이브 자동 백업을 쓸 수 없습니다. 아래 「파일로 내보내기」에서 드라이브를 고르면 드라이브에 저장됩니다.</p>
        ) : (
          <DriveManager />
        )}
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
        {isNative ? <NativeAlarmCheck sound={settings.sound} vibrate={settings.vibrate} /> : <AlarmCheck notify={settings.notify} />}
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
