import type { MigrationInterface, QueryRunner } from 'typeorm';

const ESTADOS =
  "'PENDIENTE_SINCRONIZACION', 'RECIBIDO', 'PENDIENTE_PAGO', 'PAGO_EN_REVISION', 'PAGO_CONFIRMADO', " +
  "'PAGO_RECHAZADO', 'CONFIRMADO', 'PREPARADO', 'ENTREGADO', 'CANCELADO'";
const MOTIVOS_ANTES = "'REPOSICION', 'CORRECCION_CONTEO', 'DANADO_VENCIDO', 'OTRO'";
const MOTIVOS_AHORA = `${MOTIVOS_ANTES}, 'RESERVA_PEDIDO', 'LIBERACION_PEDIDO'`;

/**
 * Pedidos y sincronización (F6; contrato pedidos.md; D-113 a D-118).
 *
 * `up()` es aditiva:
 * - tabla `pedidos` con su secuencia `pedidos_numero_seq` (de la columna `numero`) (estado de la máquina del DERCA, marca
 *   `en_revision` de PA-03, nota opcional, cancelación);
 * - `lineas_pedido`: copia del nombre y del precio del servidor (PA-07), reservas y señales;
 * - `conflictos_sincronizacion` (RN-12, RF-SIN-06);
 * - `cambios_procesados`: el UUID de cada cambio del celular, para no repetirlo (RNF-07);
 * - los motivos `RESERVA_PEDIDO` y `LIBERACION_PEDIDO` en `movimientos_inventario`.
 *
 * `down()` lo quita. Si ya hay pedidos o movimientos de pedidos, falla y no deshace nada.
 */
export class CrearTablasPedidos1796000000001 implements MigrationInterface {
  name = 'CrearTablasPedidos1796000000001';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "pedidos" (
        "id" uuid NOT NULL,
        "numero" integer NOT NULL,
        "id_cliente" uuid NOT NULL,
        "id_vendedor" uuid NOT NULL,
        "estado" character varying(30) NOT NULL,
        "en_revision" boolean NOT NULL DEFAULT false,
        "nota" character varying(300),
        "nota_revision" character varying(300),
        "creado_en_dispositivo" TIMESTAMP WITH TIME ZONE NOT NULL,
        "creado_en" TIMESTAMP WITH TIME ZONE NOT NULL,
        "actualizado_en" TIMESTAMP WITH TIME ZONE NOT NULL,
        "cancelado_por" character varying(10),
        "motivo_cancelacion" character varying(300),
        "cancelado_en" TIMESTAMP WITH TIME ZONE,
        CONSTRAINT "pk_pedidos" PRIMARY KEY ("id"),
        CONSTRAINT "uq_pedidos_numero" UNIQUE ("numero"),
        CONSTRAINT "ck_pedidos_estado" CHECK (estado IN (${ESTADOS})),
        CONSTRAINT "ck_pedidos_cancelacion" CHECK ((estado = 'CANCELADO') = (cancelado_por IS NOT NULL AND cancelado_en IS NOT NULL)),
        CONSTRAINT "ck_pedidos_cancelado_por" CHECK (cancelado_por IS NULL OR cancelado_por IN ('CLIENTE', 'VENDEDOR')),
        CONSTRAINT "fk_pedidos_cliente" FOREIGN KEY ("id_cliente") REFERENCES "usuarios"("id"),
        CONSTRAINT "fk_pedidos_vendedor" FOREIGN KEY ("id_vendedor") REFERENCES "usuarios"("id")
      )`);
    // La secuencia pertenece a la columna: se borra con la tabla y TRUNCATE … RESTART IDENTITY la reinicia.
    await queryRunner.query(`CREATE SEQUENCE IF NOT EXISTS "pedidos_numero_seq" AS integer START 1`);
    await queryRunner.query(`ALTER SEQUENCE "pedidos_numero_seq" OWNED BY "pedidos"."numero"`);
    await queryRunner.query(`CREATE INDEX "ix_pedidos_cliente" ON "pedidos" ("id_cliente", "creado_en")`);
    await queryRunner.query(`CREATE INDEX "ix_pedidos_vendedor" ON "pedidos" ("id_vendedor", "creado_en")`);
    await queryRunner.query(`
      CREATE TABLE "lineas_pedido" (
        "id" uuid NOT NULL,
        "id_pedido" uuid NOT NULL,
        "posicion" smallint NOT NULL,
        "tipo" character varying(10) NOT NULL,
        "id_producto" uuid,
        "id_catalogo" uuid,
        "codigos" character varying(41),
        "nombre" character varying(200) NOT NULL,
        "precio_unitario" numeric(9,2),
        "cantidad" smallint NOT NULL,
        "cantidad_reservada" smallint NOT NULL DEFAULT 0,
        "senal" character varying(20),
        "precio_anterior" numeric(9,2),
        CONSTRAINT "pk_lineas_pedido" PRIMARY KEY ("id"),
        CONSTRAINT "ck_lineas_pedido_tipo" CHECK (
          (tipo = 'INMEDIATA' AND id_producto IS NOT NULL AND id_catalogo IS NULL AND codigos IS NULL)
          OR (tipo = 'ENCARGO' AND id_producto IS NULL AND id_catalogo IS NOT NULL AND codigos IS NOT NULL AND cantidad_reservada = 0)
        ),
        CONSTRAINT "ck_lineas_pedido_cantidad" CHECK (cantidad BETWEEN 1 AND 99 AND cantidad_reservada BETWEEN 0 AND cantidad),
        CONSTRAINT "ck_lineas_pedido_senal" CHECK (senal IS NULL OR senal IN ('SIN_STOCK', 'CODIGO_NO_VIGENTE')),
        CONSTRAINT "ck_lineas_pedido_precio" CHECK (precio_unitario IS NULL OR precio_unitario > 0),
        CONSTRAINT "fk_lineas_pedido_pedido" FOREIGN KEY ("id_pedido") REFERENCES "pedidos"("id") ON DELETE CASCADE
      )`);
    await queryRunner.query(`CREATE INDEX "ix_lineas_pedido_pedido" ON "lineas_pedido" ("id_pedido", "posicion")`);
    await queryRunner.query(`
      CREATE TABLE "conflictos_sincronizacion" (
        "id" uuid NOT NULL,
        "id_pedido" uuid NOT NULL,
        "tipo" character varying(10) NOT NULL,
        "detalle" jsonb NOT NULL DEFAULT '{}',
        "creado_en" TIMESTAMP WITH TIME ZONE NOT NULL,
        "resuelto_en" TIMESTAMP WITH TIME ZONE,
        CONSTRAINT "pk_conflictos_sincronizacion" PRIMARY KEY ("id"),
        CONSTRAINT "ck_conflictos_sincronizacion_tipo" CHECK (tipo IN ('STOCK', 'PRECIO', 'CODIGO')),
        CONSTRAINT "fk_conflictos_sincronizacion_pedido" FOREIGN KEY ("id_pedido") REFERENCES "pedidos"("id") ON DELETE CASCADE
      )`);
    await queryRunner.query(
      `CREATE INDEX "ix_conflictos_sincronizacion_pedido" ON "conflictos_sincronizacion" ("id_pedido")`,
    );
    await queryRunner.query(`
      CREATE TABLE "cambios_procesados" (
        "id" uuid NOT NULL,
        "id_usuario" uuid NOT NULL,
        "tipo" character varying(20) NOT NULL,
        "id_pedido" uuid NOT NULL,
        "creado_en" TIMESTAMP WITH TIME ZONE NOT NULL,
        CONSTRAINT "pk_cambios_procesados" PRIMARY KEY ("id"),
        CONSTRAINT "ck_cambios_procesados_tipo" CHECK (tipo IN ('CREAR_PEDIDO', 'MODIFICAR_PEDIDO', 'CANCELAR_PEDIDO')),
        CONSTRAINT "fk_cambios_procesados_usuario" FOREIGN KEY ("id_usuario") REFERENCES "usuarios"("id"),
        CONSTRAINT "fk_cambios_procesados_pedido" FOREIGN KEY ("id_pedido") REFERENCES "pedidos"("id") ON DELETE CASCADE
      )`);
    await queryRunner.query(
      `ALTER TABLE "movimientos_inventario" DROP CONSTRAINT "ck_movimientos_inventario_motivo"`,
    );
    await queryRunner.query(
      `ALTER TABLE "movimientos_inventario" ADD CONSTRAINT "ck_movimientos_inventario_motivo" CHECK (motivo IN (${MOTIVOS_AHORA}))`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    const [{ pedidos }] = (await queryRunner.query(`SELECT count(*)::int AS pedidos FROM "pedidos"`)) as {
      pedidos: number;
    }[];
    const [{ movimientos }] = (await queryRunner.query(
      `SELECT count(*)::int AS movimientos FROM "movimientos_inventario" WHERE motivo IN ('RESERVA_PEDIDO', 'LIBERACION_PEDIDO')`,
    )) as { movimientos: number }[];
    if (pedidos > 0 || movimientos > 0) {
      throw new Error('Hay pedidos o movimientos de pedidos: no se puede revertir sin perder datos.');
    }
    await queryRunner.query(
      `ALTER TABLE "movimientos_inventario" DROP CONSTRAINT "ck_movimientos_inventario_motivo"`,
    );
    await queryRunner.query(
      `ALTER TABLE "movimientos_inventario" ADD CONSTRAINT "ck_movimientos_inventario_motivo" CHECK (motivo IN (${MOTIVOS_ANTES}))`,
    );
    await queryRunner.query(`DROP TABLE "cambios_procesados"`);
    await queryRunner.query(`DROP TABLE "conflictos_sincronizacion"`);
    await queryRunner.query(`DROP TABLE "lineas_pedido"`);
    await queryRunner.query(`DROP TABLE "pedidos"`);
    await queryRunner.query(`DROP SEQUENCE IF EXISTS "pedidos_numero_seq"`);
  }
}
