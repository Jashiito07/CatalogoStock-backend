import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Pagos: efectivo al recibir (D-191), referencia opcional (D-193) y avisos sobre el comprobante (D-194).
 *
 * `up()` no borra ni cambia ningún dato: admite el método `EFECTIVO`, deja opcionales la referencia y el
 * comprobante (este último solo en efectivo) y agrega columnas que admiten NULL.
 * `down()` falla a propósito si ya hay pagos en efectivo o sin referencia: no los borra.
 */
export class AgregarPagoEfectivo1797500000001 implements MigrationInterface {
  name = 'AgregarPagoEfectivo1797500000001';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "pagos" ALTER COLUMN "referencia" DROP NOT NULL, ALTER COLUMN "archivo_comprobante" DROP NOT NULL, ALTER COLUMN "tipo_comprobante" DROP NOT NULL, ALTER COLUMN "tamanio_comprobante" DROP NOT NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "pagos" ADD "cobrado_por" uuid, ADD "cobrado_en" TIMESTAMP WITH TIME ZONE, ADD "huella_comprobante" character varying(64), ADD "lectura" character varying(10), ADD "repetido_en" integer`,
    );
    await queryRunner.query(`ALTER TABLE "pagos" DROP CONSTRAINT "ck_pagos_metodo"`);
    await queryRunner.query(
      `ALTER TABLE "pagos" ADD CONSTRAINT "ck_pagos_metodo" CHECK (metodo IN ('TRANSFERENCIA', 'EFECTIVO'))`,
    );
    await queryRunner.query(
      `ALTER TABLE "pagos" ADD CONSTRAINT "ck_pagos_comprobante" CHECK ((metodo = 'TRANSFERENCIA') = (archivo_comprobante IS NOT NULL) AND (archivo_comprobante IS NULL) = (tipo_comprobante IS NULL) AND (archivo_comprobante IS NULL) = (tamanio_comprobante IS NULL))`,
    );
    await queryRunner.query(
      `ALTER TABLE "pagos" ADD CONSTRAINT "ck_pagos_lectura" CHECK (lectura IS NULL OR lectura IN ('PARECE', 'NO_PARECE', 'SIN_LEER'))`,
    );
    await queryRunner.query(
      `ALTER TABLE "pagos" ADD CONSTRAINT "ck_pagos_cobro" CHECK ((cobrado_en IS NULL) = (cobrado_por IS NULL) AND (cobrado_en IS NULL OR (metodo = 'EFECTIVO' AND estado = 'CONFIRMADO')))`,
    );
    await queryRunner.query(
      `ALTER TABLE "pagos" ADD CONSTRAINT "fk_pagos_cobrado_por" FOREIGN KEY ("cobrado_por") REFERENCES "usuarios"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(`CREATE INDEX "ix_pagos_huella" ON "pagos" ("id_vendedor", "huella_comprobante")`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "ix_pagos_huella"`);
    await queryRunner.query(`ALTER TABLE "pagos" DROP CONSTRAINT "fk_pagos_cobrado_por"`);
    await queryRunner.query(`ALTER TABLE "pagos" DROP CONSTRAINT "ck_pagos_cobro"`);
    await queryRunner.query(`ALTER TABLE "pagos" DROP CONSTRAINT "ck_pagos_lectura"`);
    await queryRunner.query(`ALTER TABLE "pagos" DROP CONSTRAINT "ck_pagos_comprobante"`);
    await queryRunner.query(`ALTER TABLE "pagos" DROP CONSTRAINT "ck_pagos_metodo"`);
    await queryRunner.query(`ALTER TABLE "pagos" ADD CONSTRAINT "ck_pagos_metodo" CHECK (metodo IN ('TRANSFERENCIA'))`);
    await queryRunner.query(
      `ALTER TABLE "pagos" DROP COLUMN "repetido_en", DROP COLUMN "lectura", DROP COLUMN "huella_comprobante", DROP COLUMN "cobrado_en", DROP COLUMN "cobrado_por"`,
    );
    await queryRunner.query(
      `ALTER TABLE "pagos" ALTER COLUMN "tamanio_comprobante" SET NOT NULL, ALTER COLUMN "tipo_comprobante" SET NOT NULL, ALTER COLUMN "archivo_comprobante" SET NOT NULL, ALTER COLUMN "referencia" SET NOT NULL`,
    );
  }
}
