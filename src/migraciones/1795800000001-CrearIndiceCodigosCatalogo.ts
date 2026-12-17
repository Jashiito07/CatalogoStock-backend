import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Índice de códigos del PDF para el pedido por encargo (contrato de catálogos; D-91, D-92).
 *
 * `up()` es aditiva:
 * - tipo `estado_lectura_catalogo` y columna `catalogos.estado_lectura` (`PENDIENTE` por
 *   defecto): los catálogos ya publicados quedan pendientes y se leen al arrancar;
 * - tabla `catalogo_codigos` (código, nombre, precio de oferta, precio normal, página,
 *   advertencias y `corregido`), un código por catálogo, borrada en cascada con su
 *   catálogo;
 * - la acción `CODIGO_CATALOGO_CORREGIDO` en `accion_auditoria`, antes de
 *   `INVENTARIO_AJUSTADO` para que el orden coincida con `ACCIONES_AUDITORIA`.
 *
 * `down()` lo quita. El índice se puede volver a leer del PDF, pero las correcciones del
 * Vendedor no: si hay códigos corregidos o registros `CODIGO_CATALOGO_CORREGIDO`, falla y
 * toda la reversión se deshace.
 */
export class CrearIndiceCodigosCatalogo1795800000001 implements MigrationInterface {
  name = 'CrearIndiceCodigosCatalogo1795800000001';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "estado_lectura_catalogo" AS ENUM ('PENDIENTE', 'PROCESANDO', 'LISTA', 'FALLIDA')`,
    );
    await queryRunner.query(
      `ALTER TABLE "catalogos" ADD "estado_lectura" "estado_lectura_catalogo" NOT NULL DEFAULT 'PENDIENTE'`,
    );
    await queryRunner.query(`
      CREATE TABLE "catalogo_codigos" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "id_catalogo" uuid NOT NULL,
        "codigo" character varying(20) NOT NULL,
        "nombre" character varying(160) NOT NULL,
        "precio" numeric(7,2),
        "precio_normal" numeric(7,2),
        "pagina" integer NOT NULL,
        "advertencias" text array NOT NULL DEFAULT '{}',
        "corregido" boolean NOT NULL DEFAULT false,
        CONSTRAINT "pk_catalogo_codigos" PRIMARY KEY ("id"),
        CONSTRAINT "ck_catalogo_codigos_codigo" CHECK (codigo ~ '^[A-Z0-9]{1,20}$'),
        CONSTRAINT "ck_catalogo_codigos_precio" CHECK (precio IS NULL OR precio > 0),
        CONSTRAINT "ck_catalogo_codigos_precio_normal" CHECK (precio_normal IS NULL OR (precio IS NOT NULL AND precio_normal > precio)),
        CONSTRAINT "ck_catalogo_codigos_pagina" CHECK (pagina > 0)
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX "uq_catalogo_codigos_codigo" ON "catalogo_codigos" ("id_catalogo", "codigo")`,
    );
    await queryRunner.query(
      `ALTER TABLE "catalogo_codigos" ADD CONSTRAINT "fk_catalogo_codigos_catalogo" FOREIGN KEY ("id_catalogo") REFERENCES "catalogos"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TYPE "accion_auditoria" ADD VALUE IF NOT EXISTS 'CODIGO_CATALOGO_CORREGIDO' BEFORE 'INVENTARIO_AJUSTADO'`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    const [{ corregidos, registros }] = (await queryRunner.query(
      `SELECT
        (SELECT count(*) FROM "catalogo_codigos" WHERE "corregido") AS corregidos,
        (SELECT count(*) FROM "auditoria" WHERE "accion"::text = 'CODIGO_CATALOGO_CORREGIDO') AS registros`,
    )) as { corregidos: string; registros: string }[];
    if (Number(corregidos) > 0 || Number(registros) > 0) {
      throw new Error(
        'No se puede revertir: hay códigos corregidos por el Vendedor o registros CODIGO_CATALOGO_CORREGIDO en la bitácora, y nunca se borran.',
      );
    }

    const valores = (await queryRunner.query(
      `SELECT e.enumlabel AS valor FROM pg_enum e
       JOIN pg_type t ON t.oid = e.enumtypid
       JOIN pg_namespace n ON n.oid = t.typnamespace
       WHERE t.typname = 'accion_auditoria' AND n.nspname = current_schema()
       ORDER BY e.enumsortorder`,
    )) as { valor: string }[];
    const lista = valores
      .map((fila) => fila.valor)
      .filter((valor) => valor !== 'CODIGO_CATALOGO_CORREGIDO')
      .map((valor) => `'${valor}'`)
      .join(', ');
    await queryRunner.query(
      `ALTER TYPE "accion_auditoria" RENAME TO "accion_auditoria_anterior"`,
    );
    await queryRunner.query(`CREATE TYPE "accion_auditoria" AS ENUM (${lista})`);
    await queryRunner.query(
      `ALTER TABLE "auditoria" ALTER COLUMN "accion" TYPE "accion_auditoria" USING "accion"::text::"accion_auditoria"`,
    );
    await queryRunner.query(`DROP TYPE "accion_auditoria_anterior"`);

    await queryRunner.query(`DROP TABLE "catalogo_codigos"`);
    await queryRunner.query(`ALTER TABLE "catalogos" DROP COLUMN "estado_lectura"`);
    await queryRunner.query(`DROP TYPE "estado_lectura_catalogo"`);
  }
}
