import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Revista estilo Belcorp (REV2, D-130, D-131, D-135; contrato de catálogos).
 *
 * `up()` es aditiva: agrega a `catalogo_codigos` el `color` del tono (#rrggbb) y el `recorte` de la
 * foto del producto en la página (`recorte_x/y/ancho/alto` en %, las cuatro juntas o ninguna). Se
 * llenan al dibujar las páginas y el Vendedor los corrige en el panel. `down()` las quita.
 */
export class AgregarColorRecorteCodigos1796500000001 implements MigrationInterface {
  name = 'AgregarColorRecorteCodigos1796500000001';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "catalogo_codigos" ADD "color" varchar(7)`);
    for (const columna of ['recorte_x', 'recorte_y', 'recorte_ancho', 'recorte_alto']) {
      await queryRunner.query(`ALTER TABLE "catalogo_codigos" ADD "${columna}" numeric(5,2)`);
    }
    await queryRunner.query(
      `ALTER TABLE "catalogo_codigos" ADD CONSTRAINT "ck_catalogo_codigos_color" CHECK (color IS NULL OR color ~ '^#[0-9a-f]{6}$')`,
    );
    await queryRunner.query(
      `ALTER TABLE "catalogo_codigos" ADD CONSTRAINT "ck_catalogo_codigos_recorte" CHECK ((recorte_x IS NULL AND recorte_y IS NULL AND recorte_ancho IS NULL AND recorte_alto IS NULL) OR (recorte_x BETWEEN 0 AND 100 AND recorte_y BETWEEN 0 AND 100 AND recorte_ancho > 0 AND recorte_alto > 0 AND recorte_x + recorte_ancho <= 100.01 AND recorte_y + recorte_alto <= 100.01))`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "catalogo_codigos" DROP CONSTRAINT "ck_catalogo_codigos_recorte"`);
    await queryRunner.query(`ALTER TABLE "catalogo_codigos" DROP CONSTRAINT "ck_catalogo_codigos_color"`);
    for (const columna of ['recorte_alto', 'recorte_ancho', 'recorte_y', 'recorte_x', 'color']) {
      await queryRunner.query(`ALTER TABLE "catalogo_codigos" DROP COLUMN "${columna}"`);
    }
  }
}
