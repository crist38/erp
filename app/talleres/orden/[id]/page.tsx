'use client'

// Pantalla principal de operación: info vital + cronómetro + controles
import { useEffect, useState, useCallback } from 'react'
import { useParams, useRouter } from 'next/navigation'
import { useApp, RequireAuth } from '@/app/talleres/_components/Contexto'
import { getWorkorderDetail, getWorkcenters, startWorkorder, pauseWorkorder, resumeWorkorder, refreshWorkorderState, type Workcenter } from '@/app/talleres/_lib/odoo'
import { getWorkorderDisplayTitle, getWorkorderCode, getPVCStep, sortPVCWorkcenters, filterWorkcentersForOperator } from '@/app/talleres/_lib/formatos'
import Topbar from '@/app/talleres/_components/Topbar'
import Timer from '@/app/talleres/_components/Timer'
import CloseModal from '@/app/talleres/_components/CloseModal'
import OfflineBanner from '@/app/talleres/_components/OfflineBanner'

const STATE_LABELS: Record<string, string> = {
  pending:  'Pendiente',
  waiting:  'Esperando',
  ready:    'Listo para iniciar',
  progress: 'En Progreso',
  done:     'Terminado',
}

function WorkorderDetail() {
  const { id } = useParams<{ id: string }>()
  const { showToast, selectedWorkcenter, selectedOperator, workcenters, selectWorkcenter } = useApp()
  const router = useRouter()

  const [wo, setWo] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [actionLoading, setActionLoading] = useState(false)
  const [showClose, setShowClose] = useState(false)
  const [nextPVCWc, setNextPVCWc] = useState<Workcenter | null>(null)  // siguiente taller PVC al cerrar

  const isRunning = wo?.is_user_working === true
  const isPaused  = wo?.state === 'progress' && wo?.is_user_working === false
  const isDone    = wo?.state === 'done'
  const canStart  = ['ready', 'pending', 'waiting'].includes(wo?.state) || isPaused

  // ── Carga de datos — SIEMPRE retorna Promise para poder hacer await ──
  const load = useCallback(() => {
    setLoading(true)
    return getWorkorderDetail(Number(id))
      .then(data => { if (data) setWo(data) })
      .catch((err: any) => showToast(`Error recargando orden: ${err.message}`, 'error'))
      .finally(() => setLoading(false))
  }, [id])

  useEffect(() => { load() }, [load])

  // ── Helper genérico para acciones de botón ──────────────────
  const executeAction = async (apiFn: () => Promise<unknown>, successMsg: string) => {
    setActionLoading(true)
    try {
      await apiFn()
      // Leer state + duration + qty_produced + is_user_working
      const fresh = await refreshWorkorderState(Number(id))
      if (fresh) {
        setWo((prev: any) => ({
          ...prev,
          state:           fresh.state,
          duration:        fresh.duration,
          qty_produced:    fresh.qty_produced,
          is_user_working: fresh.is_user_working
        }))
      }
      showToast(successMsg, 'success')
    } catch (err: any) {
      showToast(err.message, 'error')
    } finally {
      setActionLoading(false)
    }
  }

  const handleStart  = () => executeAction(() => startWorkorder(Number(id)),  '▶ Cronómetro iniciado')
  const handlePause  = () => executeAction(() => pauseWorkorder(Number(id)),  '⏸ Orden pausada')
  const handleResume = () => executeAction(() => resumeWorkorder(Number(id)), '▶ Reanudado')


  if (loading) {
    return (
      <>
        <Topbar crumbs={['Detalle de Orden']} />
        <div className="loading-center">
          <div className="spinner" />
          <span>Cargando orden...</span>
        </div>
      </>
    )
  }

  if (!wo) {
    return (
      <>
        <Topbar crumbs={['Detalle de Orden']} />
        <div className="empty-state">
          <div className="empty-state-icon">❌</div>
          <div className="empty-state-title">Orden no encontrada</div>
          <button className="btn btn-primary mt-16" onClick={() => router.push('/talleres/ordenes')}>
            ← Volver
          </button>
        </div>
      </>
    )
  }

  // Convertir minutos de Odoo a segundos para el cronómetro
  const elapsedSeconds = Math.round((wo.duration || 0) * 60)
  const displayTitle = getWorkorderDisplayTitle(wo)
  const displayCode = getWorkorderCode(wo)

  return (
    <>
      <OfflineBanner />
      <Topbar crumbs={[displayTitle]} />

      <div className="page">
        {/* Header de la orden */}
        <div className="page-header">
          <div>
            <h1 className="page-title">{displayTitle}</h1>
            <p className="page-subtitle">
              {displayCode}
              &nbsp;&nbsp;
              <span className={`badge badge-${wo.state}`}>
                {STATE_LABELS[wo.state] || wo.state}
              </span>
            </p>
          </div>
          <button
            id="btn-back-orders"
            className="btn btn-ghost btn-sm"
            onClick={() => router.push('/talleres/ordenes')}
          >
            ← Volver
          </button>
        </div>



        {/* Cronómetro */}
        <div className="card" style={{ textAlign: 'center' }}>
          <Timer initialSeconds={elapsedSeconds} running={isRunning} />

          {/* Barra progreso qty */}
          {wo.qty_production > 0 && (
            <div style={{ padding: '0 24px 8px' }}>
              <div className="progress-bar-container">
                <div
                  className="progress-bar-fill"
                  style={{ width: `${Math.min(100, ((wo.qty_produced ?? 0) / wo.qty_production) * 100)}%` }}
                />
              </div>
              <p className="text-sm text-muted mt-8">
                {wo.qty_produced ?? 0} de {wo.qty_production} unidades producidas
              </p>
            </div>
          )}
        </div>

        {/* Controles de acción */}
        {!isDone && (
          <div className="timer-controls">
            {canStart && !isRunning && (
              <button
                id="btn-start"
                className="btn btn-success btn-xl"
                onClick={isPaused ? handleResume : handleStart}
                disabled={actionLoading}
              >
                ▶ {isPaused ? 'Reanudar' : 'Iniciar'}
              </button>
            )}

            {isRunning && (
              <button
                id="btn-pause"
                className="btn btn-warning btn-xl"
                onClick={handlePause}
                disabled={actionLoading}
              >
                ⏸ Pausar
              </button>
            )}

            <button
              id="btn-finish"
              className="btn btn-danger btn-xl"
              onClick={() => setShowClose(true)}
              disabled={actionLoading || (!isRunning && !isPaused)}
              style={{ minWidth: 200 }}
            >
              ✔ Finalizar
            </button>
          </div>
        )}

        {isDone && (
          <div className="card" style={{ textAlign: 'center', borderColor: 'var(--success)' }}>
            <div style={{ fontSize: '3rem' }}>✅</div>
            <p style={{ fontSize: '1.25rem', fontWeight: 800, color: 'var(--success)', marginTop: 8 }}>
              Orden completada
            </p>

            {/* Botón para ir al siguiente taller PVC (si existe) */}
            {nextPVCWc && (
              <button
                className="btn btn-primary btn-lg mt-16"
                style={{ width: '100%', fontSize: '1.1rem' }}
                onClick={() => {
                  selectWorkcenter(nextPVCWc)
                  router.push('/talleres/ordenes')
                }}
              >
                ➡️ Ir a {nextPVCWc.name}
              </button>
            )}

            <button
              className="btn btn-ghost btn-lg mt-16"
              onClick={() => router.push('/talleres/ordenes')}
            >
              ← Volver a la lista
            </button>
          </div>
        )}

        {/* Componentes (BoM) */}
        {wo.components?.length > 0 && (
          <div className="card">
            <h2 style={{ fontSize: '1rem', fontWeight: 700, marginBottom: 16, color: 'var(--text-secondary)' }}>
              📦 Componentes requeridos
            </h2>
            {wo.components.map((c: any) => (
              <div key={c.id} className="scrap-row">
                <span className="scrap-product-name">
                  {c.product_id?.[1]}
                </span>
                <span style={{ fontWeight: 700, color: 'var(--text-primary)', whiteSpace: 'nowrap' }}>
                  {Number(c.product_uom_qty).toLocaleString('es-CL', { maximumFractionDigits: 3 })} {c.product_uom?.[1] || 'uds.'}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Modal de cierre */}
      {showClose && (
        <CloseModal
          workorder={wo}
          onCancel={() => setShowClose(false)}
          onSuccess={async () => {
            setShowClose(false)
            // Marcar la orden como completada localmente para mostrar la tarjeta isDone
            setWo((prev: any) => ({ ...prev, state: 'done', is_user_working: false }))

            // Calcular el siguiente taller PVC si aplica
            const currentStep = getPVCStep(selectedWorkcenter)
            if (currentStep !== null) {
              try {
                const wcs = workcenters && workcenters.length > 0 ? workcenters : await getWorkcenters()

                const pvcWcs = sortPVCWorkcenters(
                  filterWorkcentersForOperator(wcs || [], selectedOperator)
                ).filter(wc => getPVCStep(wc) !== null)

                const nextWc = pvcWcs.find(wc => getPVCStep(wc) === currentStep + 1)
                if (nextWc) setNextPVCWc(nextWc)
              } catch (e) {
                console.error('Error calculando siguiente taller PVC:', e)
              }
            }
          }}
        />
      )}
    </>
  )
}

export default function Pagina() {
  return <RequireAuth><WorkorderDetail /></RequireAuth>
}
