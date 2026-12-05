'use client'

// Inicio de sesión con el usuario y contraseña de Odoo del operario
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useApp } from '@/app/talleres/_components/Contexto'
import OfflineBanner from '@/app/talleres/_components/OfflineBanner'

export default function LoginPage() {
  const { sistema, login, selectedOperator, isRestoring, isAuthLoading, authError, showToast } = useApp()
  const router = useRouter()

  const [user, setUser] = useState('')
  const [password, setPassword] = useState('')

  // Sesión ya activa → directo a la selección de estación
  useEffect(() => {
    if (!isRestoring && selectedOperator) router.replace('/talleres/estaciones')
  }, [isRestoring, selectedOperator, router])

  if (isRestoring) {
    return (
      <div className="loading-center" style={{ minHeight: '100vh' }}>
        <div className="spinner" />
        <span>Conectando con {sistema}...</span>
      </div>
    )
  }

  if (selectedOperator) return null

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    const operator = await login(user.trim(), password)
    if (operator) {
      setPassword('')
      showToast(`Bienvenido/a, ${operator.name.split(' ')[0]}`, 'success')
      router.push('/talleres/estaciones')
    }
  }

  return (
    <>
      <OfflineBanner />
      <div className="login-page">
        <div className="login-card">
          <div className="login-logo">
            <img
              src="/logo-texto.png"
              alt="Prowindows Logo"
              className="kiosk-logo-img"
              onError={(e) => { e.currentTarget.style.display = 'none' }}
            />
            <h1>Talleres Prowindows</h1>
            <p>Ingresa con tu usuario {sistema === 'Odoo' ? 'de Odoo' : 'del ERP'}</p>
          </div>

          <form onSubmit={handleSubmit} className="login-form">
            {authError && (
              <div className="login-error">⚠️ {authError}</div>
            )}

            <div>
              <label className="input-label" htmlFor="login-user">{sistema === 'Odoo' ? 'Usuario / Correo Odoo' : 'Correo'}</label>
              <input
                id="login-user"
                className="login-input"
                type="text"
                autoComplete="username"
                autoCapitalize="none"
                placeholder="usuario@prowindows.cl"
                value={user}
                onChange={e => setUser(e.target.value)}
                required
                autoFocus
              />
            </div>

            <div>
              <label className="input-label" htmlFor="login-pass">Contraseña</label>
              <input
                id="login-pass"
                className="login-input"
                type="password"
                autoComplete="current-password"
                placeholder="••••••••"
                value={password}
                onChange={e => setPassword(e.target.value)}
                required
              />
            </div>

            <button
              type="submit"
              className="btn btn-primary btn-lg"
              disabled={isAuthLoading}
            >
              {isAuthLoading ? '⏳ Ingresando...' : '🔒 Ingresar'}
            </button>
          </form>
        </div>
      </div>
    </>
  )
}
