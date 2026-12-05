import { cookies } from 'next/headers'
import { SESSION_COOKIE, verifySessionToken } from '@/lib/session'
import { SubNav } from './SubNav'

export const metadata = {
  title: 'Cotizador · ERP PRO WINDOWS',
}

export default async function CotizadorLayout({ children }: { children: React.ReactNode }) {
  const session = await verifySessionToken((await cookies()).get(SESSION_COOKIE)?.value)
  return (
    <>
      {session && <SubNav rol={session.rol} />}
      {children}
    </>
  )
}
