import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * SET de combinación en el índice de códigos (contrato de catálogos; D-111, D-112).
 *
 * `up()` es aditiva: agrega a `catalogo_codigos` las columnas `grupo_combinacion` y
 * `parte_combinacion`, vacías en las filas que ya existen, y una restricción que exige las
 * dos juntas (parte 1 o 2). `down()` las quita; el dato se vuelve a obtener leyendo el PDF.
 */
export class AgregarSetCombinacionCodigos1795900000001 implements MigrationInterface {
  name = 'AgregarSetCombinacionCodigos1795900000001';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "catalogo_codigos" ADD "grupo_combinacion" character varying(20)`,
    );
    await queryRunner.query(`ALTER TABLE "catalogo_codigos" ADD "parte_combinacion" smallint`);
    await queryRunner.query(
      `ALTER TABLE "catalogo_codigos" ADD CONSTRAINT "ck_catalogo_codigos_combinacion" CHECK ((grupo_combinacion IS NULL AND parte_combinacion IS NULL) OR (grupo_combinacion IS NOT NULL AND parte_combinacion IN (1, 2)))`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "catalogo_codigos" DROP CONSTRAINT "ck_catalogo_codigos_combinacion"`,
    );
    await queryRunner.query(`ALTER TABLE "catalogo_codigos" DROP COLUMN "parte_combinacion"`);
    await queryRunner.query(`ALTER TABLE "catalogo_codigos" DROP COLUMN "grupo_combinacion"`);
  }
}
