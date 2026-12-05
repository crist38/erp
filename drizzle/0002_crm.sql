CREATE TYPE "public"."estado_oportunidad" AS ENUM('abierta', 'ganada', 'perdida');--> statement-breakpoint
CREATE TYPE "public"."origen_oportunidad" AS ENUM('web', 'telefono', 'whatsapp', 'referido', 'visita_local', 'cotizador', 'otro');--> statement-breakpoint
CREATE TYPE "public"."tipo_oportunidad" AS ENUM('lead', 'oportunidad');--> statement-breakpoint
CREATE TYPE "public"."tipo_trabajo" AS ENUM('termopanel', 'ventana_pvc', 'ventana_aluminio', 'reparacion', 'recambio', 'otro');--> statement-breakpoint
CREATE TYPE "public"."modelo" AS ENUM('oportunidad', 'contacto');--> statement-breakpoint
CREATE TYPE "public"."tipo_mensaje" AS ENUM('nota', 'cambio', 'actividad', 'sistema');--> statement-breakpoint
CREATE TABLE "crm_etapas" (
	"id" serial PRIMARY KEY NOT NULL,
	"nombre" text NOT NULL,
	"secuencia" integer DEFAULT 10 NOT NULL,
	"probabilidad" integer DEFAULT 10 NOT NULL,
	"es_ganada" boolean DEFAULT false NOT NULL,
	"plegada" boolean DEFAULT false NOT NULL,
	"activa" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE "crm_etiquetas" (
	"id" serial PRIMARY KEY NOT NULL,
	"nombre" text NOT NULL,
	"color" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "crm_motivos_perdida" (
	"id" serial PRIMARY KEY NOT NULL,
	"nombre" text NOT NULL,
	"activo" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE "crm_oportunidad_etiquetas" (
	"oportunidad_id" integer NOT NULL,
	"etiqueta_id" integer NOT NULL,
	CONSTRAINT "crm_oportunidad_etiquetas_oportunidad_id_etiqueta_id_pk" PRIMARY KEY("oportunidad_id","etiqueta_id")
);
--> statement-breakpoint
CREATE TABLE "crm_oportunidades" (
	"id" serial PRIMARY KEY NOT NULL,
	"titulo" text NOT NULL,
	"tipo" "tipo_oportunidad" DEFAULT 'oportunidad' NOT NULL,
	"estado" "estado_oportunidad" DEFAULT 'abierta' NOT NULL,
	"etapa_id" integer NOT NULL,
	"orden" double precision DEFAULT 0 NOT NULL,
	"contacto_id" integer,
	"nombre_contacto" text,
	"empresa_nombre" text,
	"email" text,
	"telefono" text,
	"comuna" text,
	"vendedor_id" integer,
	"ingreso_esperado" numeric(14, 2) DEFAULT '0' NOT NULL,
	"probabilidad" integer DEFAULT 10 NOT NULL,
	"prioridad" integer DEFAULT 0 NOT NULL,
	"fecha_cierre" timestamp with time zone,
	"cerrada_en" timestamp with time zone,
	"motivo_perdida_id" integer,
	"origen" "origen_oportunidad",
	"tipo_trabajo" "tipo_trabajo",
	"descripcion" text,
	"activo" boolean DEFAULT true NOT NULL,
	"odoo_id" integer,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"actualizado_en" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "actividades" (
	"id" serial PRIMARY KEY NOT NULL,
	"modelo" "modelo" NOT NULL,
	"registro_id" integer NOT NULL,
	"tipo_id" integer NOT NULL,
	"resumen" text,
	"nota" text,
	"vence" timestamp with time zone NOT NULL,
	"asignada_a_id" integer NOT NULL,
	"creada_por_id" integer NOT NULL,
	"creada_en" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "adjuntos" (
	"id" serial PRIMARY KEY NOT NULL,
	"mensaje_id" integer NOT NULL,
	"nombre" text NOT NULL,
	"ruta" text NOT NULL,
	"mime" text NOT NULL,
	"bytes" integer NOT NULL,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "mensaje_cambios" (
	"id" serial PRIMARY KEY NOT NULL,
	"mensaje_id" integer NOT NULL,
	"campo" text NOT NULL,
	"etiqueta" text NOT NULL,
	"valor_anterior" text,
	"valor_nuevo" text
);
--> statement-breakpoint
CREATE TABLE "mensajes" (
	"id" serial PRIMARY KEY NOT NULL,
	"modelo" "modelo" NOT NULL,
	"registro_id" integer NOT NULL,
	"tipo" "tipo_mensaje" NOT NULL,
	"cuerpo" text,
	"autor_id" integer,
	"tipo_actividad_id" integer,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tipos_actividad" (
	"id" serial PRIMARY KEY NOT NULL,
	"nombre" text NOT NULL,
	"icono" text DEFAULT 'check-square' NOT NULL,
	"dias_por_defecto" integer DEFAULT 0 NOT NULL,
	"secuencia" integer DEFAULT 10 NOT NULL,
	"activo" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
ALTER TABLE "contactos" ADD COLUMN "empresa_id" integer;--> statement-breakpoint
ALTER TABLE "crm_oportunidad_etiquetas" ADD CONSTRAINT "crm_oportunidad_etiquetas_oportunidad_id_crm_oportunidades_id_fk" FOREIGN KEY ("oportunidad_id") REFERENCES "public"."crm_oportunidades"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crm_oportunidad_etiquetas" ADD CONSTRAINT "crm_oportunidad_etiquetas_etiqueta_id_crm_etiquetas_id_fk" FOREIGN KEY ("etiqueta_id") REFERENCES "public"."crm_etiquetas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crm_oportunidades" ADD CONSTRAINT "crm_oportunidades_etapa_id_crm_etapas_id_fk" FOREIGN KEY ("etapa_id") REFERENCES "public"."crm_etapas"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crm_oportunidades" ADD CONSTRAINT "crm_oportunidades_contacto_id_contactos_id_fk" FOREIGN KEY ("contacto_id") REFERENCES "public"."contactos"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crm_oportunidades" ADD CONSTRAINT "crm_oportunidades_vendedor_id_usuarios_id_fk" FOREIGN KEY ("vendedor_id") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crm_oportunidades" ADD CONSTRAINT "crm_oportunidades_motivo_perdida_id_crm_motivos_perdida_id_fk" FOREIGN KEY ("motivo_perdida_id") REFERENCES "public"."crm_motivos_perdida"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "actividades" ADD CONSTRAINT "actividades_tipo_id_tipos_actividad_id_fk" FOREIGN KEY ("tipo_id") REFERENCES "public"."tipos_actividad"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "actividades" ADD CONSTRAINT "actividades_asignada_a_id_usuarios_id_fk" FOREIGN KEY ("asignada_a_id") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "actividades" ADD CONSTRAINT "actividades_creada_por_id_usuarios_id_fk" FOREIGN KEY ("creada_por_id") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "adjuntos" ADD CONSTRAINT "adjuntos_mensaje_id_mensajes_id_fk" FOREIGN KEY ("mensaje_id") REFERENCES "public"."mensajes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mensaje_cambios" ADD CONSTRAINT "mensaje_cambios_mensaje_id_mensajes_id_fk" FOREIGN KEY ("mensaje_id") REFERENCES "public"."mensajes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mensajes" ADD CONSTRAINT "mensajes_autor_id_usuarios_id_fk" FOREIGN KEY ("autor_id") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mensajes" ADD CONSTRAINT "mensajes_tipo_actividad_id_tipos_actividad_id_fk" FOREIGN KEY ("tipo_actividad_id") REFERENCES "public"."tipos_actividad"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "crm_etiquetas_nombre_idx" ON "crm_etiquetas" USING btree ("nombre");--> statement-breakpoint
CREATE UNIQUE INDEX "crm_motivos_perdida_nombre_idx" ON "crm_motivos_perdida" USING btree ("nombre");--> statement-breakpoint
CREATE UNIQUE INDEX "crm_oportunidades_odoo_id_idx" ON "crm_oportunidades" USING btree ("odoo_id");--> statement-breakpoint
CREATE INDEX "crm_oportunidades_etapa_orden_idx" ON "crm_oportunidades" USING btree ("etapa_id","orden");--> statement-breakpoint
CREATE INDEX "crm_oportunidades_vendedor_estado_idx" ON "crm_oportunidades" USING btree ("vendedor_id","estado");--> statement-breakpoint
CREATE INDEX "crm_oportunidades_contacto_idx" ON "crm_oportunidades" USING btree ("contacto_id");--> statement-breakpoint
CREATE INDEX "actividades_registro_idx" ON "actividades" USING btree ("modelo","registro_id");--> statement-breakpoint
CREATE INDEX "actividades_asignada_vence_idx" ON "actividades" USING btree ("asignada_a_id","vence");--> statement-breakpoint
CREATE INDEX "adjuntos_mensaje_idx" ON "adjuntos" USING btree ("mensaje_id");--> statement-breakpoint
CREATE INDEX "mensaje_cambios_mensaje_idx" ON "mensaje_cambios" USING btree ("mensaje_id");--> statement-breakpoint
CREATE INDEX "mensajes_registro_idx" ON "mensajes" USING btree ("modelo","registro_id","creado_en");--> statement-breakpoint
ALTER TABLE "contactos" ADD CONSTRAINT "contactos_empresa_id_contactos_id_fk" FOREIGN KEY ("empresa_id") REFERENCES "public"."contactos"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "contactos_empresa_id_idx" ON "contactos" USING btree ("empresa_id");