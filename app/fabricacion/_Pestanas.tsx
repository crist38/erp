import Link from 'next/link'

export default function Pestanas({ activa, admin }: { activa: 'ordenes' | 'tablero' | 'talleres'; admin: boolean }) {
  const tabs = [
    { id: 'ordenes', href: '/fabricacion', label: 'Órdenes' },
    { id: 'tablero', href: '/fabricacion/tablero', label: 'Tablero por taller' },
    ...(admin ? [{ id: 'talleres', href: '/fabricacion/talleres', label: 'Talleres y operarios' }] : []),
  ]
  return (
    <div className="flex gap-1 border-b border-slate-200 mb-4">
      {tabs.map((t) => (
        <Link key={t.id} href={t.href}
          className={`px-3 py-2 text-sm -mb-px border-b-2 ${activa === t.id ? 'border-marca text-marca font-medium' : 'border-transparent text-slate-500 hover:text-slate-700'}`}>
          {t.label}
        </Link>
      ))}
    </div>
  )
}
