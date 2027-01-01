import { Suspense } from 'react'
import { useLocation } from 'react-router'
import { StateMessage } from '@/components/field'
import { MODULES } from '@/components/modules/registry'
import { PageErrorBoundary } from '@/components/page-error-boundary'
import { SectionTabs } from '@/components/section-tabs'
import { moduleForPath } from '@/lib/modules'
import type { AppModule } from '@/lib/modules'

// Recarregar, e não só redesenhar: um pedaço que falhou ao baixar fica guardado como falha pelo
// `lazy`, e um dado que quebrou a tela continuaria no cache.
const reloadApp = () => window.location.reload()

export function AppRoutes({ reload = reloadApp, modules = MODULES }: { reload?: () => void; modules?: AppModule[] }) {
  const { pathname } = useLocation()
  const { Routes: ModuleRoutes } = moduleForPath(pathname, modules)
  return (
    <>
      {/* Fora do limite de erro: as abas continuam quando a página quebra. */}
      <SectionTabs modules={modules} />
      {/* Cada módulo desenha dentro do seu próprio limite de erro; a `key` zera o erro ao trocar de página. */}
      <PageErrorBoundary key={pathname} onRetry={reload}>
        <Suspense fallback={<StateMessage>Carregando…</StateMessage>}>
          <ModuleRoutes />
        </Suspense>
      </PageErrorBoundary>
    </>
  )
}
