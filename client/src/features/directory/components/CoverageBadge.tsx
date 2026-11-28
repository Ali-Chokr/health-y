import { useI18n } from '@/i18n/context'
import type { MessageKey } from '@/i18n/messages'
import { Badge, type BadgeTone } from '@/components/ui/Card'
import type { Coverage } from '../directory'

const TONES: Record<Coverage, BadgeTone> = {
  ramq: 'success',
  public_network: 'success',
  private_insured: 'warning',
  private_paid: 'neutral',
}

/** "Covered by RAMQ", "Free (public network)", … with the explanation as a tooltip. */
export function CoverageBadge({ coverage }: { coverage: Coverage }) {
  const { t } = useI18n()
  return (
    <Badge tone={TONES[coverage]}>
      <span title={t(`directory.coverageHelp.${coverage}` as MessageKey)}>{t(`directory.coverage.${coverage}` as MessageKey)}</span>
    </Badge>
  )
}
