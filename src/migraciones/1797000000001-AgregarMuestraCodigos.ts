import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Revista: dónde está en la página la foto de cada tono, para el círculo de la ficha (D-172; DEC-120).
 *
 * `up()` es aditiva: agrega a `catalogo_codigos` la columna `muestra` (jsonb, admite NULL) con
 * `{ x, y, ancho, alto }` en % de la página. Los códigos que ya existen quedan sin muestra hasta que
 * se vuelva a leer su PDF. `down()` la quita.
 */
export class AgregarMuestraCodigos1797000000001 implements MigrationInterface {
  name = 'AgregarMuestraCodigos1797000000001';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "catalogo_codigos" ADD "muestra" jsonb`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "catalogo_codigos" DROP COLUMN "muestra"`);
  }
}
