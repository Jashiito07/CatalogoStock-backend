import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Revista: el botón «Pedir» que el Vendedor movió a mano queda fijo (D-167; DEC-117).
 *
 * `up()` es aditiva: agrega a `catalogo_codigos` la columna `boton_fijo` (booleana, NOT NULL,
 * por defecto `false`). Los códigos que ya existen quedan sin fijar hasta que el Vendedor mueva su
 * botón. `down()` la quita.
 */
export class AgregarBotonFijoCodigos1796900000001 implements MigrationInterface {
  name = 'AgregarBotonFijoCodigos1796900000001';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "catalogo_codigos" ADD "boton_fijo" boolean NOT NULL DEFAULT false`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "catalogo_codigos" DROP COLUMN "boton_fijo"`);
  }
}
