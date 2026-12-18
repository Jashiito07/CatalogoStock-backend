import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Revista: descripción breve de cada producto del catálogo (D-153; DEC-105).
 *
 * `up()` es aditiva: agrega a `catalogo_codigos` la columna `descripcion` (hasta 300 caracteres,
 * admite NULL). Los códigos que ya existen quedan con NULL hasta que se vuelva a leer su catálogo o
 * el Vendedor la escriba. `down()` la quita.
 */
export class AgregarDescripcionCodigos1796800000001 implements MigrationInterface {
  name = 'AgregarDescripcionCodigos1796800000001';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "catalogo_codigos" ADD "descripcion" character varying(300)`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "catalogo_codigos" DROP COLUMN "descripcion"`);
  }
}
