import { cn } from '@/lib/utils'

interface Props<T extends string | number> {
  label: string
  value: T
  options: { value: T; label: string }[]
  onChange: (value: T) => void
}

export function Segmented<T extends string | number>({ label, value, options, onChange }: Props<T>) {
  return (
    <div role="radiogroup" aria-label={label} className="flex rounded-full bg-surface-2 p-1 shadow-well">
      {options.map(o => (
        <button
          key={String(o.value)}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          onClick={() => onChange(o.value)}
          className={cn('num h-11 min-w-11 rounded-full px-3 text-sm', o.value === value && 'bg-muted font-bold shadow-btn')}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}
