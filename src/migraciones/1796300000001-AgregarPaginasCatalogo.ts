import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Páginas del catálogo como imágenes para la revista interactiva (D-119; contrato de catálogos).
 *
 * `up()` es aditiva: agrega a `catalogos` `estado_paginas` (mismos estados que la lectura, empieza
 * en PENDIENTE) y `total_paginas` (solo cuando están listas). Al arrancar, el servidor dibuja las
 * páginas de los catálogos VIGENTE que quedaron pendientes. `down()` las quita; las imágenes se
 * vuelven a dibujar desde el PDF.
 */
export class AgregarPaginasCatalogo1796300000001 implements MigrationInterface {
  name = 'AgregarPaginasCatalogo1796300000001';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "catalogos" ADD "estado_paginas" "estado_lectura_catalogo" NOT NULL DEFAULT 'PENDIENTE'`,
    );
    await queryRunner.query(`ALTER TABLE "catalogos" ADD "total_paginas" integer`);
    await queryRunner.query(
      `ALTER TABLE "catalogos" ADD CONSTRAINT "ck_catalogos_paginas" CHECK ((estado_paginas = 'LISTA') = (total_paginas IS NOT NULL) AND (total_paginas IS NULL OR total_paginas > 0))`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "catalogos" DROP CONSTRAINT "ck_catalogos_paginas"`);
    await queryRunner.query(`ALTER TABLE "catalogos" DROP COLUMN "total_paginas"`);
    await queryRunner.query(`ALTER TABLE "catalogos" DROP COLUMN "estado_paginas"`);
  }
}
