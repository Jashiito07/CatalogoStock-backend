import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Zona de cada código en la página del catálogo (revista interactiva, D-119; contrato de catálogos).
 *
 * `up()` es aditiva: agrega a `catalogo_codigos` las columnas `zona_x`, `zona_y`, `zona_ancho` y
 * `zona_alto` (porcentaje de la página, 0 a 100), vacías en las filas que ya existen, y una
 * restricción que exige las cuatro juntas dentro de la página. Se llenan al volver a leer el PDF.
 * `down()` las quita; el dato se vuelve a obtener leyendo el PDF.
 */
export class AgregarZonaCodigos1796200000001 implements MigrationInterface {
  name = 'AgregarZonaCodigos1796200000001';

  async up(queryRunner: QueryRunner): Promise<void> {
    for (const columna of ['zona_x', 'zona_y', 'zona_ancho', 'zona_alto']) {
      await queryRunner.query(`ALTER TABLE "catalogo_codigos" ADD "${columna}" numeric(5,2)`);
    }
    await queryRunner.query(
      `ALTER TABLE "catalogo_codigos" ADD CONSTRAINT "ck_catalogo_codigos_zona" CHECK ((zona_x IS NULL AND zona_y IS NULL AND zona_ancho IS NULL AND zona_alto IS NULL) OR (zona_x BETWEEN 0 AND 100 AND zona_y BETWEEN 0 AND 100 AND zona_ancho > 0 AND zona_alto > 0 AND zona_x + zona_ancho <= 100.01 AND zona_y + zona_alto <= 100.01))`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "catalogo_codigos" DROP CONSTRAINT "ck_catalogo_codigos_zona"`);
    for (const columna of ['zona_alto', 'zona_ancho', 'zona_y', 'zona_x']) {
      await queryRunner.query(`ALTER TABLE "catalogo_codigos" DROP COLUMN "${columna}"`);
    }
  }
}
