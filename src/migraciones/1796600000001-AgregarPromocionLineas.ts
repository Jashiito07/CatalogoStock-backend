import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Descuento por promociones en productos iguales (D-137; contrato de pedidos).
 *
 * `up()` es aditiva: agrega a `lineas_pedido` el `porcentaje_promocion` que se fija al recibir el
 * pedido (20 stock, 10 revista, 5 revista 2x1 o SET). Las líneas que ya existen quedan en 0: sus
 * pedidos se hicieron antes de la promoción y su total no cambia. `down()` la quita.
 */
export class AgregarPromocionLineas1796600000001 implements MigrationInterface {
  name = 'AgregarPromocionLineas1796600000001';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "lineas_pedido" ADD "porcentaje_promocion" smallint NOT NULL DEFAULT 0`);
    await queryRunner.query(
      `ALTER TABLE "lineas_pedido" ADD CONSTRAINT "ck_lineas_pedido_promocion" CHECK (porcentaje_promocion BETWEEN 0 AND 100)`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "lineas_pedido" DROP CONSTRAINT "ck_lineas_pedido_promocion"`);
    await queryRunner.query(`ALTER TABLE "lineas_pedido" DROP COLUMN "porcentaje_promocion"`);
  }
}
