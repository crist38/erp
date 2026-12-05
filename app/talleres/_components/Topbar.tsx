'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useApp } from '@/app/talleres/_components/Contexto'

export default function Topbar({ crumbs = [] }: { crumbs?: string[] }) {
  const { selectedWorkcenter, selectedOperator, logout } = useApp()
  const router = useRouter()

  return (
    <div className="topbar">
      <Link href="/talleres" className="topbar-logo" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <img
          src="/logo.png"
          alt="Logo"
          style={{ height: 32, width: 'auto', objectFit: 'contain' }}
          onError={(e) => { e.currentTarget.style.display = 'none' }}
        />
        <span>Talleres Prowindows</span>
      </Link>

      <div className="topbar-breadcrumb">
        {selectedOperator && (
          <>
            <span style={{ color: 'var(--accent)', fontWeight: 700 }}>
              👷 {selectedOperator.name.split(' ')[0]}
            </span>
            <span style={{ color: 'var(--text-muted)' }}>›</span>
          </>
        )}
        {selectedWorkcenter && (
          <>
            <span>{selectedWorkcenter.name}</span>
          </>
        )}
        {crumbs.map((c, i) => (
          <span key={i} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ color: 'var(--text-muted)' }}>›</span>
            <span>{c}</span>
          </span>
        ))}
      </div>

      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <button
          className="btn btn-ghost btn-sm"
          onClick={() => { logout(); router.push('/talleres') }}
          title="Cerrar sesión"
        >
          🚪 Salir
        </button>
      </div>
    </div>
  )
}
