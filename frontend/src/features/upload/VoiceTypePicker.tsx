import type { VoiceType } from '../../lib/api'
import { Segmented, type SegmentOption } from '../../ui'

const OPTIONS: SegmentOption<VoiceType>[] = [
  { value: 'auto', label: 'Auto' },
  { value: 'low', label: 'Low' },
  { value: 'high', label: 'High' },
]

export function VoiceTypePicker({ value, onChange }: { value: VoiceType; onChange: (v: VoiceType) => void }) {
  return (
    <div>
      <div className="mb-2.5 flex items-baseline justify-between gap-4">
        <h2 className="eyebrow">Voice type</h2>
        <span className="text-xs text-ink-3">Auto finds your range and filters music bleed</span>
      </div>
      <Segmented label="Voice type" options={OPTIONS} value={value} onChange={onChange} />
    </div>
  )
}
