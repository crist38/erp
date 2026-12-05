CREATE TYPE "public"."tipo_movimiento" AS ENUM('stock_inicial', 'entrada', 'salida', 'traspaso', 'ajuste', 'consumo', 'produccion', 'entrega', 'merma');--> statement-breakpoint
CREATE TABLE "bodegas" (
	"id" serial PRIMARY KEY NOT NULL,
	"nombre" text NOT NULL,
	"codigo" text NOT NULL,
	"es_merma" boolean DEFAULT false NOT NULL,
	"secuencia" integer DEFAULT 10 NOT NULL,
	"activa" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE "existencias" (
	"producto_id" integer NOT NULL,
	"bodega_id" integer NOT NULL,
	"cantidad" numeric(14, 3) DEFAULT '0' NOT NULL,
	"reservada" numeric(14, 3) DEFAULT '0' NOT NULL,
	"actualizado_en" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "existencias_producto_id_bodega_id_pk" PRIMARY KEY("producto_id","bodega_id")
);
--> statement-breakpoint
CREATE TABLE "movimientos_stock" (
	"id" serial PRIMARY KEY NOT NULL,
	"fecha" timestamp with time zone DEFAULT now() NOT NULL,
	"tipo" "tipo_movimiento" NOT NULL,
	"producto_id" integer NOT NULL,
	"cantidad" numeric(14, 3) NOT NULL,
	"desde_bodega_id" integer,
	"hacia_bodega_id" integer,
	"documento" text,
	"notas" text,
	"costo_unitario" numeric(14, 2),
	"usuario_id" integer,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "productos" ADD COLUMN "controla_stock" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "productos" ADD COLUMN "stock_minimo" numeric(14, 3) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "existencias" ADD CONSTRAINT "existencias_producto_id_productos_id_fk" FOREIGN KEY ("producto_id") REFERENCES "public"."productos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "existencias" ADD CONSTRAINT "existencias_bodega_id_bodegas_id_fk" FOREIGN KEY ("bodega_id") REFERENCES "public"."bodegas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "movimientos_stock" ADD CONSTRAINT "movimientos_stock_producto_id_productos_id_fk" FOREIGN KEY ("producto_id") REFERENCES "public"."productos"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "movimientos_stock" ADD CONSTRAINT "movimientos_stock_desde_bodega_id_bodegas_id_fk" FOREIGN KEY ("desde_bodega_id") REFERENCES "public"."bodegas"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "movimientos_stock" ADD CONSTRAINT "movimientos_stock_hacia_bodega_id_bodegas_id_fk" FOREIGN KEY ("hacia_bodega_id") REFERENCES "public"."bodegas"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "movimientos_stock" ADD CONSTRAINT "movimientos_stock_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "bodegas_codigo_idx" ON "bodegas" USING btree ("codigo");--> statement-breakpoint
CREATE INDEX "existencias_bodega_idx" ON "existencias" USING btree ("bodega_id");--> statement-breakpoint
CREATE INDEX "movimientos_stock_producto_idx" ON "movimientos_stock" USING btree ("producto_id","fecha");--> statement-breakpoint
CREATE INDEX "movimientos_stock_fecha_idx" ON "movimientos_stock" USING btree ("fecha");--> statement-breakpoint
INSERT INTO "bodegas" ("nombre", "codigo", "es_merma", "secuencia") VALUES
	('Bodega principal', 'PRIN', false, 10),
	('Taller', 'TALL', false, 20),
	('Despacho', 'DESP', false, 30),
	('Mermas', 'MERM', true, 40)
ON CONFLICT DO NOTHING;
