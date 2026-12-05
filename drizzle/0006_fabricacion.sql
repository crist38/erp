CREATE TYPE "public"."estado_of" AS ENUM('confirmada', 'en_curso', 'terminada', 'cancelada');--> statement-breakpoint
CREATE TYPE "public"."estado_ot" AS ENUM('espera', 'lista', 'en_curso', 'pausada', 'terminada', 'cancelada');--> statement-breakpoint
CREATE TYPE "public"."linea_taller" AS ENUM('vidrio', 'pvc', 'aluminio');--> statement-breakpoint
CREATE TYPE "public"."tipo_of" AS ENUM('termopanel', 'monolitico', 'ventana_pvc', 'ventana_aluminio');--> statement-breakpoint
ALTER TYPE "public"."modelo" ADD VALUE 'orden_fabricacion';--> statement-breakpoint
CREATE SEQUENCE "public"."ordenes_fabricacion_numero_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1;--> statement-breakpoint
CREATE TABLE "of_componentes" (
	"id" serial PRIMARY KEY NOT NULL,
	"of_id" integer NOT NULL,
	"producto_id" integer,
	"codigo" text,
	"descripcion" text NOT NULL,
	"cantidad" numeric(14, 3) NOT NULL,
	"unidad" text DEFAULT 'Unidad' NOT NULL,
	"nota" text,
	"secuencia" integer DEFAULT 10 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "of_mermas" (
	"id" serial PRIMARY KEY NOT NULL,
	"of_id" integer NOT NULL,
	"ot_id" integer,
	"componente_id" integer,
	"producto_id" integer,
	"descripcion" text NOT NULL,
	"cantidad" numeric(14, 3) NOT NULL,
	"unidad" text DEFAULT 'Unidad' NOT NULL,
	"usuario_id" integer,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "operarios_talleres" (
	"usuario_id" integer NOT NULL,
	"taller_id" integer NOT NULL,
	CONSTRAINT "operarios_talleres_usuario_id_taller_id_pk" PRIMARY KEY("usuario_id","taller_id")
);
--> statement-breakpoint
CREATE TABLE "ordenes_fabricacion" (
	"id" serial PRIMARY KEY NOT NULL,
	"numero" text NOT NULL,
	"tipo" "tipo_of" NOT NULL,
	"estado" "estado_of" DEFAULT 'confirmada' NOT NULL,
	"venta_id" integer,
	"venta_linea_id" integer,
	"posicion" text,
	"cliente" text,
	"descripcion" text NOT NULL,
	"cantidad" numeric(14, 3) DEFAULT '1' NOT NULL,
	"horas_previstas" numeric(8, 2),
	"detalle" jsonb,
	"creado_por" integer,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"terminada_en" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "ordenes_trabajo" (
	"id" serial PRIMARY KEY NOT NULL,
	"of_id" integer NOT NULL,
	"taller_id" integer NOT NULL,
	"secuencia" integer DEFAULT 10 NOT NULL,
	"nombre" text NOT NULL,
	"estado" "estado_ot" DEFAULT 'espera' NOT NULL,
	"cantidad" numeric(14, 3) DEFAULT '1' NOT NULL,
	"cantidad_hecha" numeric(14, 3) DEFAULT '0' NOT NULL,
	"duracion_prevista" numeric(10, 2) DEFAULT '60' NOT NULL,
	"iniciada_en" timestamp with time zone,
	"terminada_en" timestamp with time zone,
	"terminada_por" integer
);
--> statement-breakpoint
CREATE TABLE "ot_tiempos" (
	"id" serial PRIMARY KEY NOT NULL,
	"ot_id" integer NOT NULL,
	"usuario_id" integer,
	"inicio" timestamp with time zone DEFAULT now() NOT NULL,
	"fin" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "talleres" (
	"id" serial PRIMARY KEY NOT NULL,
	"nombre" text NOT NULL,
	"codigo" text NOT NULL,
	"linea" "linea_taller" NOT NULL,
	"secuencia" integer DEFAULT 10 NOT NULL,
	"activo" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
ALTER TABLE "of_componentes" ADD CONSTRAINT "of_componentes_of_id_ordenes_fabricacion_id_fk" FOREIGN KEY ("of_id") REFERENCES "public"."ordenes_fabricacion"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "of_componentes" ADD CONSTRAINT "of_componentes_producto_id_productos_id_fk" FOREIGN KEY ("producto_id") REFERENCES "public"."productos"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "of_mermas" ADD CONSTRAINT "of_mermas_of_id_ordenes_fabricacion_id_fk" FOREIGN KEY ("of_id") REFERENCES "public"."ordenes_fabricacion"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "of_mermas" ADD CONSTRAINT "of_mermas_ot_id_ordenes_trabajo_id_fk" FOREIGN KEY ("ot_id") REFERENCES "public"."ordenes_trabajo"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "of_mermas" ADD CONSTRAINT "of_mermas_componente_id_of_componentes_id_fk" FOREIGN KEY ("componente_id") REFERENCES "public"."of_componentes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "of_mermas" ADD CONSTRAINT "of_mermas_producto_id_productos_id_fk" FOREIGN KEY ("producto_id") REFERENCES "public"."productos"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "of_mermas" ADD CONSTRAINT "of_mermas_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "operarios_talleres" ADD CONSTRAINT "operarios_talleres_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "operarios_talleres" ADD CONSTRAINT "operarios_talleres_taller_id_talleres_id_fk" FOREIGN KEY ("taller_id") REFERENCES "public"."talleres"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ordenes_fabricacion" ADD CONSTRAINT "ordenes_fabricacion_venta_id_ventas_id_fk" FOREIGN KEY ("venta_id") REFERENCES "public"."ventas"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ordenes_fabricacion" ADD CONSTRAINT "ordenes_fabricacion_venta_linea_id_venta_lineas_id_fk" FOREIGN KEY ("venta_linea_id") REFERENCES "public"."venta_lineas"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ordenes_fabricacion" ADD CONSTRAINT "ordenes_fabricacion_creado_por_usuarios_id_fk" FOREIGN KEY ("creado_por") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ordenes_trabajo" ADD CONSTRAINT "ordenes_trabajo_of_id_ordenes_fabricacion_id_fk" FOREIGN KEY ("of_id") REFERENCES "public"."ordenes_fabricacion"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ordenes_trabajo" ADD CONSTRAINT "ordenes_trabajo_taller_id_talleres_id_fk" FOREIGN KEY ("taller_id") REFERENCES "public"."talleres"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ordenes_trabajo" ADD CONSTRAINT "ordenes_trabajo_terminada_por_usuarios_id_fk" FOREIGN KEY ("terminada_por") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ot_tiempos" ADD CONSTRAINT "ot_tiempos_ot_id_ordenes_trabajo_id_fk" FOREIGN KEY ("ot_id") REFERENCES "public"."ordenes_trabajo"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ot_tiempos" ADD CONSTRAINT "ot_tiempos_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "of_componentes_of_idx" ON "of_componentes" USING btree ("of_id");--> statement-breakpoint
CREATE INDEX "of_mermas_of_idx" ON "of_mermas" USING btree ("of_id");--> statement-breakpoint
CREATE UNIQUE INDEX "ordenes_fabricacion_numero_idx" ON "ordenes_fabricacion" USING btree ("numero");--> statement-breakpoint
CREATE INDEX "ordenes_fabricacion_venta_idx" ON "ordenes_fabricacion" USING btree ("venta_id");--> statement-breakpoint
CREATE INDEX "ordenes_fabricacion_estado_idx" ON "ordenes_fabricacion" USING btree ("estado");--> statement-breakpoint
CREATE INDEX "ordenes_trabajo_of_idx" ON "ordenes_trabajo" USING btree ("of_id");--> statement-breakpoint
CREATE INDEX "ordenes_trabajo_taller_idx" ON "ordenes_trabajo" USING btree ("taller_id","estado");--> statement-breakpoint
CREATE INDEX "ot_tiempos_ot_idx" ON "ot_tiempos" USING btree ("ot_id");--> statement-breakpoint
CREATE UNIQUE INDEX "talleres_codigo_idx" ON "talleres" USING btree ("codigo");--> statement-breakpoint
INSERT INTO "talleres" ("nombre", "codigo", "linea", "secuencia") VALUES
	('Taller Corte Vidrio', 'CVID', 'vidrio', 10),
	('Taller Termopaneles', 'TERMO', 'vidrio', 20),
	('Taller Corte Perfiles PVC', 'PVC1', 'pvc', 30),
	('Taller Corte Armado PVC', 'PVC2', 'pvc', 40),
	('Taller Corte Armado Final PVC', 'PVC3', 'pvc', 50),
	('Taller Aluminio', 'ALU', 'aluminio', 60)
ON CONFLICT DO NOTHING;
