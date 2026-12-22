import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Revista: la foto que el Vendedor sube para un producto, en lugar del recorte de la página (D-187;
 * DEC-118, DEC-139).
 *
 * `up()` es aditiva: agrega a `catalogo_codigos` la columna `foto` (uuid, admite NULL) con el
 * identificador de la imagen guardada (`<uuid>.webp`). Los códigos que ya existen quedan sin foto
 * propia y siguen mostrando el recorte. `down()` la quita (los archivos no se tocan).
 */
export class AgregarFotoCodigos1797300000001 implements MigrationInterface {
  name = 'AgregarFotoCodigos1797300000001';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "catalogo_codigos" ADD "foto" uuid`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "catalogo_codigos" DROP COLUMN "foto"`);
  }
}
