# ERP PRO WINDOWS

Sistema propio de PRO WINDOWS para reemplazar Odoo: ventas y CRM, fabricación, bodega y compras de termopaneles y ventanas de PVC y aluminio, para unos 15 usuarios.

## Plan

1. **Base propia** (este paso): base de datos, login con roles, clientes/proveedores, productos/insumos e importación desde Odoo.
2. **Ventas y CRM**: oportunidades, cotizaciones (integrando el cotizador de termopaneles) y ventas.
3. **Fabricación y bodega**: órdenes de taller por etapa y stock de insumos.
4. **Compras**: proveedores, órdenes de compra, recepción y alertas de stock mínimo.

Después vienen los tickets de postventa (reparación y recambio) con vista móvil para técnicos en terreno.

## Módulos que todavía trabajan con Odoo

El cotizador de termopaneles y la app de Talleres, que antes estaban en los repositorios
crist38/Termopanel y crist38/talleres, ahora son parte de este ERP. Siguen leyendo y escribiendo
en Odoo (ventas, órdenes de fabricación y de trabajo, compras) hasta que cada módulo pase a la base propia.
Necesitan las variables `ODOO_*` de `.env.example` y que Odoo esté activo.

- **Cotizador** (`/cotizador`): termopaneles, vidrio monolítico, formas, planchas a cortar, fabricación de obras,
  reposiciones, cotizaciones, reportes y configuración de precios. Usa el login del ERP: cada usuario queda
  enlazado a su usuario de Odoo por email (columna `usuarios.odoo_uid`, que también llena `importar-odoo`),
  y las ventas que crea quedan a su nombre en Odoo. Si Odoo no está configurado, no responde o el usuario no
  existe allá, las cotizaciones se guardan en Firebase como antes. Desde una oportunidad del CRM, los botones
  de **Cotizaciones** abren el cotizador con el cliente cargado y al guardar la cotización queda enlazada.
- **Talleres** (`/talleres`): interfaz de operario para tablets. No usa el login del ERP: cada operario entra
  con su usuario y contraseña de Odoo para que iniciar, pausar y cerrar órdenes quede a su nombre. El navegador
  habla con Odoo a través de `/api/talleres/odoo/...` (reemplaza el proxy Express de la app anterior). La sesión
  se cierra tras 3 minutos sin uso. Los talleres que ve cada operario se definen en `app/talleres/_lib/formatos.ts`.

## Stack

- [Next.js](https://nextjs.org/) 16 (App Router, Server Actions), React 19 y TypeScript
- PostgreSQL con [Drizzle ORM](https://orm.drizzle.team/)
- Tailwind CSS 4
- Sesión propia: cookie firmada con HMAC y contraseñas con scrypt

## Puesta en marcha

1. Crea una base PostgreSQL (local, [Neon](https://neon.tech) o [Supabase](https://supabase.com)).
2. Copia `.env.example` a `.env.local` y completa `DATABASE_URL` y `SESSION_SECRET` (mínimo 32 caracteres aleatorios, por ejemplo `openssl rand -hex 32`).
3. Instala y prepara la base:
   ```bash
   npm install
   npm run db:migrate
   npm run crear-admin -- tu@correo.cl "Tu Nombre" una_clave_segura
   ```
4. Opcional, copiar datos desde Odoo (requiere las variables `ODOO_*` y que Odoo esté activo):
   ```bash
   npm run importar-odoo
   ```
   Se puede repetir: actualiza lo ya importado y no escribe en Odoo. Los usuarios importados quedan con rol Vendedor y sin contraseña; Administración les asigna rol y contraseña en **Usuarios**.
5. Opcional, copiar datos desde la base Access antigua (`SODIVALBD.mdb`):
   ```bash
   npm run importar-sodival -- ruta/a/SODIVALBD.mdb
   ```
   Trae clientes y proveedores (cruzados por RUT con lo que ya exista, sin pisar datos), las 77 líneas de producto como categorías y los productos con precio y último costo. Los productos sin ventas desde 2019 quedan inactivos (cámbialo con `--activos-desde=AÑO`, o `--activos-desde=0` para dejarlos todos activos). Los precios son de la última vez que se usó esa base (2021): revísalos. No importa los usuarios antiguos ni el historial de ventas. El archivo `.mdb` no se sube al repositorio.
6. Carga las etapas iniciales del CRM (se puede repetir):
   ```bash
   npm run semilla-crm
   ```
7. Carga los insumos de bodega (se puede repetir):
   ```bash
   npm run semilla-bodega
   ```
   Crea las categorías y los productos con control de stock: planchas de vidrio (formato normal 1830×2440 para cada vidrio del cotizador y jumbo 3300×2500 para incoloro), separadores por espesor y color, y escuadras. Los perfiles de PVC y aluminio se crean en **Productos** con el código del proveedor (ej. `66307VER153`) y la casilla *Controla stock*. Después haz el primer **Conteo físico** de cada bodega: queda como stock inicial.
8. `npm run dev` y abre [http://localhost:3000](http://localhost:3000).

Si cambias el esquema (`lib/db/schema/`), genera la migración con `npm run db:generate` y aplícala con `npm run db:migrate`.

En Vercel define `DATABASE_URL` y `SESSION_SECRET` en las variables de entorno del proyecto antes del primer despliegue, y corre la migración y `crear-admin` apuntando a esa base.

## Bodega

`/bodega` muestra las existencias por bodega (Bodega principal, Taller, Despacho y Mermas; las crea la migración) y avisa los insumos en o bajo su stock mínimo. Lo que está en Mermas no cuenta como disponible.

- **Entrada, Salida, Traspaso y Merma** registran movimientos de varias líneas con documento y notas. No se puede sacar más de lo que hay.
- **Conteo físico** deja el saldo igual a lo contado; la diferencia queda como ajuste (o stock inicial la primera vez).
- **Movimientos** es el historial, filtrable por bodega, tipo y producto.

Las existencias solo cambian a través de `registrarMovimiento` y `ajustarAConteo` (`lib/bodega/stock.ts`), dentro de una transacción que bloquea el saldo. Las órdenes de fabricación y las ventas descontarán stock por ahí en las etapas siguientes; por ahora la bodega no habla con Odoo.

## Ventas

Con `MODO_VENTAS=propio` las cotizaciones y ventas viven en la base del ERP (Paso 3, etapa 2) y no en Odoo:

- El **Cotizador** guarda y edita en la tabla `ventas` (número S10001 en adelante, para no confundirse con las ventas de Odoo). Los clientes se buscan y crean en los contactos del ERP. Los abonos y la configuración de precios quedan en Postgres; la configuración se lee de Firebase solo hasta guardarla una vez desde Configuración.
- Al **confirmar**, la venta queda confirmada en el ERP. Con `MODO_FABRICACION=propio` se crean sus órdenes de fabricación en el ERP (ver Fabricación). Con `MODO_FABRICACION=odoo`, las órdenes de fabricación se siguen creando en Odoo con el número de la venta como origen; si Odoo no está, se avisa y la venta queda confirmada igual.
- `/ventas` lista las ventas con su saldo. La ficha muestra líneas, totales, abonos, adjuntos, historial y el folio de la **factura del SII** (se emite en el portal del SII y aquí solo se anota). Estados: cotización, enviada, confirmada, en fabricación, lista para entrega, entregada y cancelada.
- **Ventanas desde WinPerfil** (`/ventas/winperfil`): se sube el presupuesto PDF y el ERP lee las ventanas, medidas, vidrios, precios y totales, propone el cliente y si es PVC o aluminio, y crea la cotización con el PDF adjunto. Estas ventas aparecen en Fabricación de obras del Cotizador para cargar las medidas de los termopaneles.
- Las ventas hechas desde una oportunidad del CRM quedan enlazadas a ella (botones de Cotizaciones y *Ventanas (WinPerfil)*).

Los reportes y las reposiciones del Cotizador siguen leyendo Odoo hasta la etapa 5.

## Fabricación

Con `MODO_FABRICACION=propio` (y `MODO_VENTAS=propio`) las órdenes viven en el ERP (Paso 3, etapa 3):

- Una **orden de fabricación** (OF/00001...) por producto, con una **orden de trabajo** por taller, en secuencia: al terminar una, la siguiente queda lista. Cuando todas las órdenes de una venta terminan, la venta pasa a *Lista para entrega*.
  - Termopanel: Taller Corte Vidrio → Taller Termopaneles (mismos textos que las órdenes de Odoo). Monolítico: Taller Corte Vidrio.
  - Ventana PVC: Taller Corte Perfiles PVC → Taller Corte Armado PVC → Taller Corte Armado Final PVC. Ventana de aluminio: Taller Aluminio (un solo paso).
- Se crean al **confirmar** una venta del Cotizador, al **enviar a fabricación** una obra (Fabricación de obras) o, en las ventas de ventanas, al subir el **Listado de montaje** de WinPerfil en la ficha de la venta: el ERP lee cada ventana (serie, color, medida, perfiles con largo y ángulos de corte, accesorios, termopaneles y horas de fabricación), lo muestra y crea una OF por ventana y una por cada termopanel.
- Cada OF guarda sus **componentes** (vidrio en m², separador, escuadras, perfiles y accesorios), enlazados al producto de bodega cuando el código existe. Se descontarán del stock en la etapa 4.
- `/fabricacion`: órdenes con su avance, tablero por taller y, para Administración, los talleres y qué talleres ve cada operario.
- **Talleres** (`/talleres`) trabaja sobre estas órdenes sin cambios en la app: `/api/talleres/odoo` responde las mismas llamadas que Odoo con los datos del ERP. Cada operario entra con su correo y contraseña del ERP (rol Taller); si ya entró al ERP en ese equipo, entra directo. Iniciar, pausar y terminar queda a su nombre con los tiempos, y las mermas que informa quedan en la orden.

## Roles

| Rol | Puede |
| --- | --- |
| Administración | Todo, incluida la página Usuarios |
| Vendedor | CRM (todas las oportunidades); Ventas (y enviar ventanas a fabricación con el Listado de montaje); ver Fabricación; Cotizador; ver existencias de bodega; ver y editar clientes y proveedores; ver productos |
| Bodega | Bodega (entradas, salidas, traspasos, mermas y conteos); ver Fabricación; ver y editar clientes, proveedores y productos |
| Taller | Talleres; Fabricación (ver órdenes, iniciar y terminar trabajos); Cotizador (fabricación de obras, reposiciones); ver existencias de bodega; ver clientes y productos |
| Técnico en terreno | Ver clientes y productos |

La configuración de precios del Cotizador es solo de Administración. Talleres: con `MODO_FABRICACION=odoo` entra quien tenga usuario en Odoo; con `propio`, los usuarios del ERP con rol Taller o Administración.

Las reglas de acceso por sección están en `lib/roles.ts` (las aplica `proxy.ts`) y cada acción del servidor revisa el rol con `requireRol`. Desactivar a un usuario corta su acceso de inmediato.

## Estructura

- `app/`: páginas y acciones del servidor (`app/actions`)
- `app/crm/`: CRM. Tablero Kanban (`_kanban/`, arrastrar y soltar con dnd-kit) y ficha de oportunidad
- `app/cotizador/`, `app/actions/cotizador/` y `lib/cotizador/`: Cotizador (cálculos, PDF, conexión con Odoo y Firebase); `lib/cotizador/sesion.ts` enlaza el usuario del ERP con el de Odoo
- `app/talleres/` y `app/api/talleres/odoo/`: Talleres (páginas, estado del operario y puente con Odoo)
- `lib/odoo.ts`: cliente JSON-RPC de Odoo con el usuario de API
- `lib/db/`: conexión a la base y esquema por módulo en `lib/db/schema/` (`base`, `crm`, `chatter`, `bodega`, `ventas`, `fabricacion`); migraciones en `drizzle/`
- `app/components/chatter/` y `lib/chatter/`: chatter compartido por todos los módulos (notas, actividades programadas e historial de cambios); hoy en oportunidades y contactos. `/crm/actividades` lista las actividades pendientes de cada usuario
- `app/ventas/`, `app/actions/ventas/` y `lib/ventas/`: Ventas propias (`servicio.ts` imita a `sale.order` para el Cotizador; `winperfil.ts` lee el presupuesto PDF; `modo.ts` es el interruptor MODO_VENTAS)
- `app/fabricacion/`, `app/actions/fabricacion.ts` y `lib/fabricacion/`: Fabricación propia (`servicio.ts` arma y avanza las órdenes; `listado.ts` lee el Listado de montaje; `talleresOdoo.ts` responde a Talleres como Odoo)
- `app/bodega/`, `app/actions/bodega.ts` y `lib/bodega/`: Bodega (existencias, movimientos y conteo)
- `lib/session.ts`, `lib/auth/`, `lib/roles.ts`: sesión, contraseñas y permisos
- `scripts/`: `crear-admin`, `importar-odoo`, `importar-sodival`, `semilla-crm` y `semilla-bodega`
