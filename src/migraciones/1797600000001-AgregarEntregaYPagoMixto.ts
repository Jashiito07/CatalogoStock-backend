import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Forma de entrega (D-195), costo de la encomienda (D-197) y pago mixto (D-196).
 *
 * `up()` no borra ni cambia ningún dato: agrega columnas que admiten NULL o tienen un valor inicial, y admite
 * el método `MIXTO`. Los pedidos anteriores quedan sin forma de entrega y con envío 0.
 * `down()` falla a propósito si ya hay pagos mixtos: no los borra.
 */
export class AgregarEntregaYPagoMixto1797600000001 implements MigrationInterface {
  name = 'AgregarEntregaYPagoMixto1797600000001';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "pedidos" ADD "entrega" character varying(10), ADD "entrega_direccion" character varying(200), ADD "entrega_por_whatsapp" boolean NOT NULL DEFAULT false, ADD "entrega_destino" character varying(80), ADD "entrega_transporte" character varying(80), ADD "costo_envio" numeric(7,2) NOT NULL DEFAULT '0', ADD "costo_encomienda" numeric(7,2)`,
    );
    await queryRunner.query(
      `ALTER TABLE "pedidos" ADD CONSTRAINT "ck_pedidos_entrega" CHECK (entrega IS NULL OR entrega IN ('RETIRO', 'DELIVERY', 'ENCOMIENDA'))`,
    );
    await queryRunner.query(
      `ALTER TABLE "pedidos" ADD CONSTRAINT "ck_pedidos_costo_envio" CHECK (costo_envio >= 0 AND (costo_envio = 0 OR entrega IS NOT DISTINCT FROM 'DELIVERY') AND (costo_encomienda IS NULL OR (costo_encomienda > 0 AND entrega IS NOT DISTINCT FROM 'ENCOMIENDA')))`,
    );
    await queryRunner.query(`ALTER TABLE "perfiles_vendedor" ADD "costo_delivery" numeric(4,2) NOT NULL DEFAULT '1.5'`);
    await queryRunner.query(
      `ALTER TABLE "perfiles_vendedor" ADD CONSTRAINT "ck_perfiles_vendedor_costo_delivery" CHECK (costo_delivery >= 0)`,
    );
    await queryRunner.query(`ALTER TABLE "pagos" ADD "monto_efectivo" numeric(9,2)`);
    await queryRunner.query(
      `ALTER TABLE "pagos" DROP CONSTRAINT "ck_pagos_metodo", DROP CONSTRAINT "ck_pagos_comprobante", DROP CONSTRAINT "ck_pagos_cobro"`,
    );
    await queryRunner.query(
      `ALTER TABLE "pagos" ADD CONSTRAINT "ck_pagos_metodo" CHECK (metodo IN ('TRANSFERENCIA', 'EFECTIVO', 'MIXTO'))`,
    );
    await queryRunner.query(
      `ALTER TABLE "pagos" ADD CONSTRAINT "ck_pagos_monto_efectivo" CHECK ((metodo = 'MIXTO') = (monto_efectivo IS NOT NULL) AND (monto_efectivo IS NULL OR monto_efectivo > 0))`,
    );
    await queryRunner.query(
      `ALTER TABLE "pagos" ADD CONSTRAINT "ck_pagos_comprobante" CHECK ((metodo <> 'EFECTIVO') = (archivo_comprobante IS NOT NULL) AND (archivo_comprobante IS NULL) = (tipo_comprobante IS NULL) AND (archivo_comprobante IS NULL) = (tamanio_comprobante IS NULL))`,
    );
    await queryRunner.query(
      `ALTER TABLE "pagos" ADD CONSTRAINT "ck_pagos_cobro" CHECK ((cobrado_en IS NULL) = (cobrado_por IS NULL) AND (cobrado_en IS NULL OR (metodo <> 'TRANSFERENCIA' AND estado = 'CONFIRMADO')))`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "pagos" DROP CONSTRAINT "ck_pagos_cobro", DROP CONSTRAINT "ck_pagos_comprobante", DROP CONSTRAINT "ck_pagos_monto_efectivo", DROP CONSTRAINT "ck_pagos_metodo"`,
    );
    await queryRunner.query(
      `ALTER TABLE "pagos" ADD CONSTRAINT "ck_pagos_metodo" CHECK (metodo IN ('TRANSFERENCIA', 'EFECTIVO'))`,
    );
    await queryRunner.query(
      `ALTER TABLE "pagos" ADD CONSTRAINT "ck_pagos_comprobante" CHECK ((metodo = 'TRANSFERENCIA') = (archivo_comprobante IS NOT NULL) AND (archivo_comprobante IS NULL) = (tipo_comprobante IS NULL) AND (archivo_comprobante IS NULL) = (tamanio_comprobante IS NULL))`,
    );
    await queryRunner.query(
      `ALTER TABLE "pagos" ADD CONSTRAINT "ck_pagos_cobro" CHECK ((cobrado_en IS NULL) = (cobrado_por IS NULL) AND (cobrado_en IS NULL OR (metodo = 'EFECTIVO' AND estado = 'CONFIRMADO')))`,
    );
    await queryRunner.query(`ALTER TABLE "pagos" DROP COLUMN "monto_efectivo"`);
    await queryRunner.query(`ALTER TABLE "perfiles_vendedor" DROP CONSTRAINT "ck_perfiles_vendedor_costo_delivery"`);
    await queryRunner.query(`ALTER TABLE "perfiles_vendedor" DROP COLUMN "costo_delivery"`);
    await queryRunner.query(`ALTER TABLE "pedidos" DROP CONSTRAINT "ck_pedidos_costo_envio", DROP CONSTRAINT "ck_pedidos_entrega"`);
    await queryRunner.query(
      `ALTER TABLE "pedidos" DROP COLUMN "costo_encomienda", DROP COLUMN "costo_envio", DROP COLUMN "entrega_transporte", DROP COLUMN "entrega_destino", DROP COLUMN "entrega_por_whatsapp", DROP COLUMN "entrega_direccion", DROP COLUMN "entrega"`,
    );
  }
}
