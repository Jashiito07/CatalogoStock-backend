import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Revista: botón «Pedir» en todas las páginas donde aparece un código (D-138; contrato de catálogos).
 *
 * `up()` es aditiva: agrega a `catalogo_codigos` la lista `ubicaciones` (jsonb) con las otras páginas
 * donde aparece cada código (`[{ pagina, zona, recorte }]`). Los códigos que ya existen quedan con
 * `[]` hasta que se vuelva a leer su catálogo. `down()` la quita.
 */
export class AgregarUbicacionesCodigos1796700000001 implements MigrationInterface {
  name = 'AgregarUbicacionesCodigos1796700000001';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "catalogo_codigos" ADD "ubicaciones" jsonb NOT NULL DEFAULT '[]'`);
    await queryRunner.query(
      `ALTER TABLE "catalogo_codigos" ADD CONSTRAINT "ck_catalogo_codigos_ubicaciones" CHECK (jsonb_typeof(ubicaciones) = 'array')`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "catalogo_codigos" DROP CONSTRAINT "ck_catalogo_codigos_ubicaciones"`);
    await queryRunner.query(`ALTER TABLE "catalogo_codigos" DROP COLUMN "ubicaciones"`);
  }
}
