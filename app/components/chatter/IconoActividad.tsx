import { CheckSquare, Mail, Phone, Ruler, Users, type LucideIcon } from 'lucide-react'

// tipos_actividad.icono guarda el nombre del ícono de Lucide
const ICONOS: Record<string, LucideIcon> = {
  phone: Phone,
  users: Users,
  mail: Mail,
  ruler: Ruler,
  'check-square': CheckSquare,
}

export function IconoActividad({ icono, size = 14, className }: { icono: string; size?: number; className?: string }) {
  const Icono = ICONOS[icono] ?? CheckSquare
  return <Icono size={size} className={className} />
}
