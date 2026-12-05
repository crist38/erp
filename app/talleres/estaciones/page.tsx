'use client'

import { useEffect, useState, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import { useApp, RequireAuth } from '@/app/talleres/_components/Contexto'
import { getWorkcenters, type Workcenter } from '@/app/talleres/_lib/odoo'
import { filterWorkcentersForOperator, sortPVCWorkcenters, getPVCStep, PVC_SEQUENCE } from '@/app/talleres/_lib/formatos'
import Topbar from '@/app/talleres/_components/Topbar'
import OfflineBanner from '@/app/talleres/_components/OfflineBanner'

// Iconos por nombre de workcenter (heurística)
function getIcon(name = '') {
  const n = name.toLowerCase()
  if (n.includes('cort'))    return '✂️'
  if (n.includes('ensam'))   return '🔧'
  if (n.includes('sold'))    return '🔥'
  if (n.includes('pintur'))  return '🎨'
  if (n.includes('empaque')) return '📦'
  if (n.includes('control')) return '🔍'
  if (n.includes('cristal')) return '🪟'
  if (n.includes('perfil'))  return '📐'
  if (n.includes('doblad'))  return '↩️'
  return '🏭'
}

function WorkcenterSelect() {
  const { sistema, selectedOperator, selectWorkcenter, setWorkcenters, showToast } = useApp()
  const router = useRouter()
  const [workcenters, setWcList] = useState<Workcenter[]>([])
  const [loading, setLoading] = useState(true)

  const loadWorkcenters = useCallback(() => {
    setLoading(true)
    getWorkcenters()
      .then(list => {
        const safeList = list || []
        setWcList(safeList)
        setWorkcenters(safeList)   // persistir en contexto global
      })
      .catch((err: any) => {
        // La sesión expirada ya la maneja AppContext (vuelve al login)
        if (!err.message?.includes('expiró')) {
          showToast(`Error cargando centros: ${err.message}`, 'error')
        }
      })
      .finally(() => setLoading(false))
  }, [showToast, setWorkcenters])

  useEffect(() => {
    loadWorkcenters()
  }, [loadWorkcenters])

  const handleSelect = (wc: Workcenter) => {
    selectWorkcenter(wc)
    router.push('/talleres/ordenes')
  }

  // En el ERP los talleres de cada operario se asignan en Fabricación > Talleres y operarios
  const availableWorkcenters = sortPVCWorkcenters(sistema === 'Odoo' ? filterWorkcentersForOperator(workcenters, selectedOperator) : workcenters)

  return (
    <>
      <OfflineBanner />
      <Topbar />
      <div className="page workcenter-page">
        <div className="page-header">
          <div>
            <h1 className="page-title">Selecciona tu Centro de Trabajo</h1>
            <p className="page-subtitle">
              {selectedOperator ? `Operador: ${selectedOperator.name}` : 'Toca la estación donde estás operando hoy'}
            </p>
          </div>
          <div className="flex gap-8">
            <button
              id="btn-refresh-workcenters"
              className="btn btn-ghost btn-sm"
              onClick={loadWorkcenters}
              disabled={loading}
            >
              🔄 Actualizar
            </button>
          </div>
        </div>

        {loading ? (
          <div className="loading-center">
            <div className="spinner" />
            <span>Cargando centros de trabajo...</span>
          </div>
        ) : availableWorkcenters.length === 0 ? (
          <div className="empty-state">
            <div className="empty-state-icon">🏭</div>
            <div className="empty-state-title">Sin centros asignados</div>
            <div className="empty-state-desc">
              No hay estaciones de trabajo disponibles para {selectedOperator?.name || 'este operario'}.
            </div>
            <button
              className="btn btn-primary mt-16"
              onClick={loadWorkcenters}
            >
              🔄 Reintentar
            </button>
          </div>
        ) : (
          <div className="grid-4">
            {availableWorkcenters.map(wc => {
              const pvcStep = getPVCStep(wc)
              const totalPVCSteps = PVC_SEQUENCE.length
              return (
                <button
                  key={wc.id}
                  id={`workcenter-${wc.id}`}
                  className="card card-interactive workcenter-card"
                  onClick={() => handleSelect(wc)}
                  aria-label={`Seleccionar ${wc.name}`}
                >
                  {/* Badge de paso de secuencia PVC */}
                  {pvcStep !== null && (
                    <div style={{
                      position: 'absolute',
                      top: 10,
                      right: 12,
                      background: 'var(--primary)',
                      color: '#fff',
                      borderRadius: '9999px',
                      fontSize: '0.7rem',
                      fontWeight: 700,
                      padding: '2px 8px',
                      letterSpacing: '0.03em',
                    }}>
                      Paso {pvcStep}/{totalPVCSteps}
                    </div>
                  )}
                  <div className="workcenter-icon">{getIcon(wc.name)}</div>
                  <div className="workcenter-name">{wc.name}</div>
                  {wc.code && <div className="workcenter-code">{wc.code}</div>}
                </button>
              )
            })}
          </div>
        )}
      </div>

    </>
  )
}

export default function Pagina() {
  return <RequireAuth><WorkcenterSelect /></RequireAuth>
}
