import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'
import { eq } from 'drizzle-orm'
import { Encabezado } from '@/app/components/ui'
import { getDb, schema } from '@/lib/db'
import { FormWinperfil } from './FormWinperfil'

export const dynamic = 'force-dynamic'

export default async function WinperfilPage({ searchParams }: { searchParams: Promise<{ crm?: string }> }) {
  const crm = Number((await searchParams).crm) || null
  const [op] = crm
    ? await getDb().select({ id: schema.crmOportunidades.id, titulo: schema.crmOportunidades.titulo })
        .from(schema.crmOportunidades).where(eq(schema.crmOportunidades.id, crm)).limit(1)
    : []
  return (
    <main className="max-w-5xl mx-auto p-4 sm:p-6">
      <Link href={op ? `/crm/${op.id}` : '/ventas'} className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-marca mb-2">
        <ArrowLeft size={14} /> {op ? op.titulo : 'Ventas'}
      </Link>
      <Encabezado titulo="Ventanas desde WinPerfil"
        descripcion="Suba el presupuesto PDF de WinPerfil. El ERP lee las ventanas, sus precios y los totales, y crea la cotización con el PDF adjunto." />
      <FormWinperfil oportunidad={op ?? null} />
    </main>
  )
}
