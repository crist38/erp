CREATE TYPE "public"."estado_venta" AS ENUM('borrador', 'enviada', 'confirmada', 'en_fabricacion', 'lista_entrega', 'entregada', 'cancelada');--> statement-breakpoint
CREATE TYPE "public"."tipo_venta" AS ENUM('termopaneles', 'monoliticos', 'formas', 'ventanas_pvc', 'ventanas_aluminio');--> statement-breakpoint
ALTER TYPE "public"."sistema_cotizacion" ADD VALUE 'erp';--> statement-breakpoint
ALTER TYPE "public"."modelo" ADD VALUE 'venta';--> statement-breakpoint
CREATE SEQUENCE "public"."ventas_numero_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 10001 CACHE 1;--> statement-breakpoint
CREATE TABLE "configuracion" (
	"clave" text PRIMARY KEY NOT NULL,
	"valor" jsonb NOT NULL,
	"actualizado_por" integer,
	"actualizado_en" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "venta_abonos" (
	"id" serial PRIMARY KEY NOT NULL,
	"venta_id" integer NOT NULL,
	"fecha" date NOT NULL,
	"monto" numeric(14, 2) NOT NULL,
	"medio" text NOT NULL,
	"nota" text
);
--> statement-breakpoint
CREATE TABLE "venta_adjuntos" (
	"id" serial PRIMARY KEY NOT NULL,
	"venta_id" integer NOT NULL,
	"nombre" text NOT NULL,
	"tipo_mime" text NOT NULL,
	"tamano" integer NOT NULL,
	"contenido" "bytea" NOT NULL,
	"subido_por" integer,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "venta_lineas" (
	"id" serial PRIMARY KEY NOT NULL,
	"venta_id" integer NOT NULL,
	"secuencia" integer DEFAULT 0 NOT NULL,
	"producto_id" integer,
	"descripcion" text NOT NULL,
	"cantidad" numeric(14, 3) DEFAULT '1' NOT NULL,
	"precio_unitario" numeric(14, 2) DEFAULT '0' NOT NULL,
	"descuento" numeric(5, 2) DEFAULT '0' NOT NULL,
	"subtotal" numeric(14, 2) DEFAULT '0' NOT NULL,
	"ancho_m" numeric(10, 4),
	"alto_m" numeric(10, 4),
	"detalle" jsonb
);
--> statement-breakpoint
CREATE TABLE "ventas" (
	"id" serial PRIMARY KEY NOT NULL,
	"numero" text NOT NULL,
	"tipo" "tipo_venta" NOT NULL,
	"estado" "estado_venta" DEFAULT 'borrador' NOT NULL,
	"cliente_id" integer NOT NULL,
	"vendedor_id" integer,
	"oportunidad_id" integer,
	"obra" text,
	"fecha_entrega" text,
	"referencia_externa" text,
	"neto" numeric(14, 2) DEFAULT '0' NOT NULL,
	"iva" numeric(14, 2) DEFAULT '0' NOT NULL,
	"total" numeric(14, 2) DEFAULT '0' NOT NULL,
	"folio_factura" text,
	"fecha_factura" date,
	"medidas_fabricacion" jsonb,
	"confirmada_en" timestamp with time zone,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"actualizado_en" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "configuracion" ADD CONSTRAINT "configuracion_actualizado_por_usuarios_id_fk" FOREIGN KEY ("actualizado_por") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "venta_abonos" ADD CONSTRAINT "venta_abonos_venta_id_ventas_id_fk" FOREIGN KEY ("venta_id") REFERENCES "public"."ventas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "venta_adjuntos" ADD CONSTRAINT "venta_adjuntos_venta_id_ventas_id_fk" FOREIGN KEY ("venta_id") REFERENCES "public"."ventas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "venta_adjuntos" ADD CONSTRAINT "venta_adjuntos_subido_por_usuarios_id_fk" FOREIGN KEY ("subido_por") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "venta_lineas" ADD CONSTRAINT "venta_lineas_venta_id_ventas_id_fk" FOREIGN KEY ("venta_id") REFERENCES "public"."ventas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "venta_lineas" ADD CONSTRAINT "venta_lineas_producto_id_productos_id_fk" FOREIGN KEY ("producto_id") REFERENCES "public"."productos"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ventas" ADD CONSTRAINT "ventas_cliente_id_contactos_id_fk" FOREIGN KEY ("cliente_id") REFERENCES "public"."contactos"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ventas" ADD CONSTRAINT "ventas_vendedor_id_usuarios_id_fk" FOREIGN KEY ("vendedor_id") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ventas" ADD CONSTRAINT "ventas_oportunidad_id_crm_oportunidades_id_fk" FOREIGN KEY ("oportunidad_id") REFERENCES "public"."crm_oportunidades"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "venta_abonos_venta_idx" ON "venta_abonos" USING btree ("venta_id");--> statement-breakpoint
CREATE INDEX "venta_adjuntos_venta_idx" ON "venta_adjuntos" USING btree ("venta_id");--> statement-breakpoint
CREATE INDEX "venta_lineas_venta_idx" ON "venta_lineas" USING btree ("venta_id","secuencia");--> statement-breakpoint
CREATE UNIQUE INDEX "ventas_numero_idx" ON "ventas" USING btree ("numero");--> statement-breakpoint
CREATE INDEX "ventas_cliente_idx" ON "ventas" USING btree ("cliente_id");--> statement-breakpoint
CREATE INDEX "ventas_oportunidad_idx" ON "ventas" USING btree ("oportunidad_id");--> statement-breakpoint
CREATE INDEX "ventas_estado_idx" ON "ventas" USING btree ("estado","creado_en");