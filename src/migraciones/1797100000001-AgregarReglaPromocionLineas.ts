import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Promoción solo en la 2.ª unidad (D-173, que cambia D-137).
 *
 * `up()` es aditiva: agrega a `lineas_pedido` la columna `promocion_por_pares` (booleana). Las líneas
 * que ya existen quedan en `true`: se hicieron con la regla anterior (una de cada par) y su total no
 * cambia. Las nuevas se guardan en `false`. `down()` la quita.
 */
export class AgregarReglaPromocionLineas1797100000001 implements MigrationInterface {
  name = 'AgregarReglaPromocionLineas1797100000001';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "lineas_pedido" ADD "promocion_por_pares" boolean NOT NULL DEFAULT true`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "lineas_pedido" DROP COLUMN "promocion_por_pares"`);
  }
}
