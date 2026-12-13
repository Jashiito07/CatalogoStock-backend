import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Programa de fidelidad (FID, D-97 a D-102, D-126 a D-129; contrato fidelidad.md).
 *
 * `up()` es aditiva:
 * - `fidelidad_programas`: interruptor por Vendedor (sin fila = encendido, D-129);
 * - `fidelidad_premios`: un premio no usado por Cliente y Vendedor a la vez (índice único parcial);
 * - `fidelidad_fichas`: una por pedido entregado (`id_pedido` único); `id_premio` la marca como canjeada;
 * - `pedidos`: `id_premio_fidelidad` y `descuento_fidelidad` (0 por defecto);
 * - la acción `PROGRAMA_FIDELIDAD_CAMBIADO` al final de `accion_auditoria`.
 *
 * `down()` quita las tablas y columnas. El valor del tipo de auditoría no se puede quitar en
 * PostgreSQL sin recrear el tipo: queda sin uso (no afecta a la API).
 */
export class CrearProgramaFidelidad1796400000001 implements MigrationInterface {
  name = 'CrearProgramaFidelidad1796400000001';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "fidelidad_programas" ("id_vendedor" uuid NOT NULL, "activo" boolean NOT NULL DEFAULT true, "actualizado_en" TIMESTAMP WITH TIME ZONE NOT NULL, CONSTRAINT "pk_fidelidad_programas" PRIMARY KEY ("id_vendedor"))`,
    );
    await queryRunner.query(
      `CREATE TABLE "fidelidad_premios" ("id" uuid NOT NULL, "id_cliente" uuid NOT NULL, "id_vendedor" uuid NOT NULL, "estado" varchar(12) NOT NULL, "id_pedido" uuid, "creado_en" TIMESTAMP WITH TIME ZONE NOT NULL, "actualizado_en" TIMESTAMP WITH TIME ZONE NOT NULL, CONSTRAINT "ck_fidelidad_premios_estado" CHECK (estado IN ('DISPONIBLE', 'RESERVADO', 'USADO')), CONSTRAINT "ck_fidelidad_premios_pedido" CHECK ((estado = 'DISPONIBLE') = (id_pedido IS NULL)), CONSTRAINT "pk_fidelidad_premios" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "uq_fidelidad_premios_pendiente" ON "fidelidad_premios" ("id_cliente", "id_vendedor") WHERE estado <> 'USADO'`,
    );
    await queryRunner.query(`CREATE INDEX "ix_fidelidad_premios_pedido" ON "fidelidad_premios" ("id_pedido")`);
    await queryRunner.query(
      `CREATE TABLE "fidelidad_fichas" ("id" uuid NOT NULL, "id_cliente" uuid NOT NULL, "id_vendedor" uuid NOT NULL, "id_pedido" uuid NOT NULL, "id_premio" uuid, "creado_en" TIMESTAMP WITH TIME ZONE NOT NULL, CONSTRAINT "uq_fidelidad_fichas_pedido" UNIQUE ("id_pedido"), CONSTRAINT "pk_fidelidad_fichas" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "ix_fidelidad_fichas_libres" ON "fidelidad_fichas" ("id_cliente", "id_vendedor", "creado_en") WHERE id_premio IS NULL`,
    );
    await queryRunner.query(`ALTER TABLE "pedidos" ADD "id_premio_fidelidad" uuid`);
    await queryRunner.query(
      `ALTER TABLE "pedidos" ADD "descuento_fidelidad" numeric(9,2) NOT NULL DEFAULT '0'`,
    );
    await queryRunner.query(
      `ALTER TABLE "pedidos" ADD CONSTRAINT "ck_pedidos_descuento_fidelidad" CHECK (descuento_fidelidad >= 0 AND (id_premio_fidelidad IS NOT NULL OR descuento_fidelidad = 0))`,
    );
    await queryRunner.query(
      `ALTER TYPE "accion_auditoria" ADD VALUE IF NOT EXISTS 'PROGRAMA_FIDELIDAD_CAMBIADO'`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "pedidos" DROP CONSTRAINT "ck_pedidos_descuento_fidelidad"`);
    await queryRunner.query(`ALTER TABLE "pedidos" DROP COLUMN "descuento_fidelidad"`);
    await queryRunner.query(`ALTER TABLE "pedidos" DROP COLUMN "id_premio_fidelidad"`);
    await queryRunner.query(`DROP TABLE "fidelidad_fichas"`);
    await queryRunner.query(`DROP TABLE "fidelidad_premios"`);
    await queryRunner.query(`DROP TABLE "fidelidad_programas"`);
  }
}
