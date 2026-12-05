CREATE TYPE "public"."sistema_cotizacion" AS ENUM('termopanel');--> statement-breakpoint
CREATE TABLE "crm_cotizaciones" (
	"id" serial PRIMARY KEY NOT NULL,
	"oportunidad_id" integer NOT NULL,
	"sistema" "sistema_cotizacion" DEFAULT 'termopanel' NOT NULL,
	"tipo" text NOT NULL,
	"referencia" text NOT NULL,
	"numero" text,
	"total" numeric(14, 2) DEFAULT '0' NOT NULL,
	"confirmada" boolean DEFAULT false NOT NULL,
	"url" text,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"actualizado_en" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "crm_cotizaciones" ADD CONSTRAINT "crm_cotizaciones_oportunidad_id_crm_oportunidades_id_fk" FOREIGN KEY ("oportunidad_id") REFERENCES "public"."crm_oportunidades"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "crm_cotizaciones_referencia_idx" ON "crm_cotizaciones" USING btree ("sistema","tipo","referencia");--> statement-breakpoint
CREATE INDEX "crm_cotizaciones_oportunidad_idx" ON "crm_cotizaciones" USING btree ("oportunidad_id");