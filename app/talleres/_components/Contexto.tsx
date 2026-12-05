'use client'

// Estado global de Talleres: sesión Odoo del operario, centro de trabajo elegido,
// cierre de sesión por inactividad y avisos (antes src/context/AppContext.jsx).

import { createContext, useContext, useReducer, useCallback, useEffect, useRef } from 'react'
import {
  authenticate as odooAuth, getCurrentSession, logoutSession, SESSION_EXPIRED_EVENT,
  type Operador, type Workcenter,
} from '../_lib/odoo'

const INACTIVITY_TIMEOUT_MS = 3 * 60 * 1000 // 3 minutos de inactividad
// El centro elegido se guarda en la pestaña para no perderlo al recargar
const CLAVE_CENTRO = 'talleres_centro'

type TipoToast = 'success' | 'error' | 'info'

interface Estado {
  isRestoring: boolean
  authError: string | null
  isAuthLoading: boolean
  selectedOperator: Operador | null
  selectedWorkcenter: Workcenter | null
  workcenters: Workcenter[]
  toast: { message: string; type: TipoToast } | null
}

type Accion =
  | { type: 'AUTH_START' }
  | { type: 'AUTH_SUCCESS'; operator: Operador }
  | { type: 'AUTH_ERROR'; error: string }
  | { type: 'AUTH_LOGOUT' }
  | { type: 'RESTORE_DONE' }
  | { type: 'SET_WORKCENTERS'; workcenters: Workcenter[] }
  | { type: 'SET_WORKCENTER'; workcenter: Workcenter }
  | { type: 'CLEAR_WORKCENTER' }
  | { type: 'SHOW_TOAST'; message: string; toastType: TipoToast }
  | { type: 'HIDE_TOAST' }

const initialState: Estado = {
  isRestoring: true,
  authError: null,
  isAuthLoading: false,
  selectedOperator: null,
  selectedWorkcenter: null,
  workcenters: [],
  toast: null,
}

function reducer(state: Estado, action: Accion): Estado {
  switch (action.type) {
    case 'AUTH_START':
      return { ...state, isAuthLoading: true, authError: null }
    case 'AUTH_SUCCESS':
      return { ...state, selectedOperator: action.operator, isRestoring: false, isAuthLoading: false, authError: null }
    case 'AUTH_ERROR':
      return { ...state, selectedOperator: null, isAuthLoading: false, authError: action.error }
    case 'AUTH_LOGOUT':
      return { ...initialState, isRestoring: false }
    case 'RESTORE_DONE':
      return { ...state, isRestoring: false }
    case 'SET_WORKCENTERS':
      return { ...state, workcenters: action.workcenters }
    case 'SET_WORKCENTER':
      return { ...state, selectedWorkcenter: action.workcenter }
    case 'CLEAR_WORKCENTER':
      return { ...state, selectedWorkcenter: null }
    case 'SHOW_TOAST':
      return { ...state, toast: { message: action.message, type: action.toastType } }
    case 'HIDE_TOAST':
      return { ...state, toast: null }
    default:
      return state
  }
}

interface ContextoTalleres extends Estado {
  /** Dónde viven las órdenes: 'Odoo' o 'el ERP' (MODO_FABRICACION=propio) */
  sistema: string
  login: (user: string, password: string) => Promise<Operador | null>
  logout: () => void
  selectWorkcenter: (wc: Workcenter) => void
  setWorkcenters: (list: Workcenter[]) => void
  clearWorkcenter: () => void
  showToast: (message: string, type?: TipoToast) => void
}

const AppContext = createContext<ContextoTalleres | null>(null)

export function AppProvider({ children, sistema = 'Odoo' }: { children: React.ReactNode; sistema?: string }) {
  const [state, dispatch] = useReducer(reducer, initialState)
  const inactivityTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const showToast = useCallback((message: string, type: TipoToast = 'info') => {
    dispatch({ type: 'SHOW_TOAST', message, toastType: type })
    setTimeout(() => dispatch({ type: 'HIDE_TOAST' }), 4000)
  }, [])

  // Restaurar sesión Odoo existente (p. ej. tras recargar la página) y el centro elegido
  useEffect(() => {
    try {
      const guardado = sessionStorage.getItem(CLAVE_CENTRO)
      if (guardado) dispatch({ type: 'SET_WORKCENTER', workcenter: JSON.parse(guardado) })
    } catch { /* sin centro guardado */ }
    getCurrentSession().then((session) => {
      if (session) dispatch({ type: 'AUTH_SUCCESS', operator: session })
      else dispatch({ type: 'RESTORE_DONE' })
    })
  }, [])

  const login = useCallback(async (user: string, password: string) => {
    dispatch({ type: 'AUTH_START' })
    try {
      const operator = await odooAuth(user, password)
      dispatch({ type: 'AUTH_SUCCESS', operator })
      return operator
    } catch (err: any) {
      dispatch({ type: 'AUTH_ERROR', error: err.message })
      return null
    }
  }, [])

  const logout = useCallback(() => {
    sessionStorage.removeItem(CLAVE_CENTRO)
    dispatch({ type: 'AUTH_LOGOUT' })
    logoutSession()
  }, [])

  // Sesión Odoo expirada sin posibilidad de renovar → volver al login
  useEffect(() => {
    const onExpired = () => {
      dispatch({ type: 'AUTH_LOGOUT' })
      showToast('🔒 La sesión expiró. Ingresa nuevamente.', 'info')
    }
    window.addEventListener(SESSION_EXPIRED_EVENT, onExpired)
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, onExpired)
  }, [showToast])

  const selectWorkcenter = useCallback((wc: Workcenter) => {
    sessionStorage.setItem(CLAVE_CENTRO, JSON.stringify(wc))
    dispatch({ type: 'SET_WORKCENTER', workcenter: wc })
  }, [])

  const setWorkcenters = useCallback((list: Workcenter[]) =>
    dispatch({ type: 'SET_WORKCENTERS', workcenters: list }), [])

  const clearWorkcenter = useCallback(() => {
    sessionStorage.removeItem(CLAVE_CENTRO)
    dispatch({ type: 'CLEAR_WORKCENTER' })
  }, [])

  // Cierre de sesión por inactividad
  useEffect(() => {
    if (!state.selectedOperator) return

    const resetTimer = () => {
      if (inactivityTimerRef.current) clearTimeout(inactivityTimerRef.current)
      inactivityTimerRef.current = setTimeout(() => {
        logout()
        showToast('🔒 Sesión cerrada por inactividad', 'info')
      }, INACTIVITY_TIMEOUT_MS)
    }

    const events = ['mousemove', 'touchstart', 'keydown', 'click', 'scroll']
    events.forEach((ev) => window.addEventListener(ev, resetTimer))
    resetTimer()

    return () => {
      if (inactivityTimerRef.current) clearTimeout(inactivityTimerRef.current)
      events.forEach((ev) => window.removeEventListener(ev, resetTimer))
    }
  }, [state.selectedOperator, logout, showToast])

  return (
    <AppContext.Provider value={{ ...state, sistema, login, logout, selectWorkcenter, setWorkcenters, clearWorkcenter, showToast }}>
      {children}
    </AppContext.Provider>
  )
}

export const useApp = () => {
  const ctx = useContext(AppContext)
  if (!ctx) throw new Error('useApp debe usarse dentro de <AppProvider>')
  return ctx
}

/** Exige operario con sesión: mientras restaura no muestra nada, sin sesión vuelve al login. */
export function RequireAuth({ children }: { children: React.ReactNode }) {
  const { selectedOperator, isRestoring } = useApp()
  const sinSesion = !isRestoring && !selectedOperator
  useEffect(() => {
    if (sinSesion) window.location.replace('/talleres')
  }, [sinSesion])
  if (isRestoring || !selectedOperator) return null
  return <>{children}</>
}
