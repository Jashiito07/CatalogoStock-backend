import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Pagos: qué pasó con el dinero cuando se canceló el pedido (D-189; DEC-141).
 *
 * `up()` es aditiva: agrega a `pagos` las columnas `devolucion`, `devolucion_por` y `devolucion_en`, que
 * admiten NULL. No cambia ningún dato: los pagos de pedidos cancelados antes quedan en NULL.
 * `down()` quita las columnas.
 */
export class AgregarDevolucionPagos1797400000001 implements MigrationInterface {
  name = 'AgregarDevolucionPagos1797400000001';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "pagos" ADD "devolucion" character varying(10), ADD "devolucion_por" uuid, ADD "devolucion_en" TIMESTAMP WITH TIME ZONE`,
    );
    await queryRunner.query(
      `ALTER TABLE "pagos" ADD CONSTRAINT "ck_pagos_devolucion" CHECK ((devolucion IS NULL OR devolucion IN ('PENDIENTE', 'DEVUELTO', 'SIN_DINERO')) AND (devolucion IN ('DEVUELTO', 'SIN_DINERO')) IS TRUE = (devolucion_en IS NOT NULL))`,
    );
    await queryRunner.query(
      `ALTER TABLE "pagos" ADD CONSTRAINT "fk_pagos_devolucion_por" FOREIGN KEY ("devolucion_por") REFERENCES "usuarios"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "pagos" DROP CONSTRAINT "fk_pagos_devolucion_por"`);
    await queryRunner.query(`ALTER TABLE "pagos" DROP CONSTRAINT "ck_pagos_devolucion"`);
    await queryRunner.query(
      `ALTER TABLE "pagos" DROP COLUMN "devolucion_en", DROP COLUMN "devolucion_por", DROP COLUMN "devolucion"`,
    );
  }
}
