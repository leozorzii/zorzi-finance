import { useMemo } from 'react'
import { AnalyticsBento } from '@/components/ui/analytics-bento'
import type { DashboardResponse } from '@/types/dashboard'
import { bentoLabels } from './labels'
import { toBentoProps } from './to-bento-props'

export function SpendingBento({ data }: { data: DashboardResponse }) {
  const props = useMemo(() => toBentoProps(data), [data])
  return <AnalyticsBento labels={bentoLabels} {...props} />
}
