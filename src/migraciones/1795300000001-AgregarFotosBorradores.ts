import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Fotos propuestas de los borradores (D-64, modifica D-55). Cambio ADITIVO:
 * columnas que admiten NULL (o con valor por defecto), para que los borradores
 * e importaciones existentes sigan siendo válidos. No borra ni modifica datos.
 *
 * - `borradores_producto.ruta_foto`: `importaciones/<uuid>.jpg`, única cuando
 *   existe (cada borrador tiene su propio archivo).
 * - `borradores_producto.foto_heredada`: la foto es la de su ficha (variante).
 * - `importaciones_producto.estado_fotos`: `PROCESANDO`, `LISTA` o `FALLIDA`;
 *   `NULL` = nunca se procesó (Leonisa o importaciones anteriores a D-64).
 * - `importaciones_producto.fotos_propuestas`: borradores con foto al terminar.
 */
export class AgregarFotosBorradores1795300000001 implements MigrationInterface {
  name = 'AgregarFotosBorradores1795300000001';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "borradores_producto"
        ADD COLUMN "ruta_foto" character varying(80) NULL,
        ADD COLUMN "foto_heredada" boolean NOT NULL DEFAULT false
    `);
    await queryRunner.query(
      `ALTER TABLE "borradores_producto" ADD CONSTRAINT "ck_borradores_producto_ruta_foto" CHECK (ruta_foto IS NULL OR ruta_foto ~ '^importaciones/[0-9a-f-]{36}[.]jpg$')`,
    );
    await queryRunner.query(
      `ALTER TABLE "borradores_producto" ADD CONSTRAINT "ck_borradores_producto_foto_heredada" CHECK (ruta_foto IS NOT NULL OR foto_heredada = false)`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "uq_borradores_producto_ruta_foto" ON "borradores_producto" ("ruta_foto")`,
    );
    await queryRunner.query(`
      ALTER TABLE "importaciones_producto"
        ADD COLUMN "estado_fotos" character varying(12) NULL,
        ADD COLUMN "fotos_propuestas" integer NULL
    `);
    await queryRunner.query(
      `ALTER TABLE "importaciones_producto" ADD CONSTRAINT "ck_importaciones_producto_estado_fotos" CHECK (estado_fotos IS NULL OR estado_fotos IN ('PROCESANDO', 'LISTA', 'FALLIDA'))`,
    );
    await queryRunner.query(
      `ALTER TABLE "importaciones_producto" ADD CONSTRAINT "ck_importaciones_producto_fotos_propuestas" CHECK (fotos_propuestas IS NULL OR fotos_propuestas >= 0)`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "importaciones_producto" DROP CONSTRAINT "ck_importaciones_producto_fotos_propuestas"`,
    );
    await queryRunner.query(
      `ALTER TABLE "importaciones_producto" DROP CONSTRAINT "ck_importaciones_producto_estado_fotos"`,
    );
    await queryRunner.query(`
      ALTER TABLE "importaciones_producto"
        DROP COLUMN "fotos_propuestas",
        DROP COLUMN "estado_fotos"
    `);
    await queryRunner.query(`DROP INDEX "uq_borradores_producto_ruta_foto"`);
    await queryRunner.query(
      `ALTER TABLE "borradores_producto" DROP CONSTRAINT "ck_borradores_producto_foto_heredada"`,
    );
    await queryRunner.query(
      `ALTER TABLE "borradores_producto" DROP CONSTRAINT "ck_borradores_producto_ruta_foto"`,
    );
    await queryRunner.query(`
      ALTER TABLE "borradores_producto"
        DROP COLUMN "foto_heredada",
        DROP COLUMN "ruta_foto"
    `);
  }
}
