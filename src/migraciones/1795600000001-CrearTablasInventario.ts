import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Inventario (F3; contrato de inventario; D-74 a D-77).
 *
 * `up()` es aditiva:
 * - tabla `existencias` (una fila por producto; sin fila = «sin registrar»);
 * - tabla `movimientos_inventario` (historial, CA-08);
 * - `productos.disponibilidad_automatica` (`false` en todos los productos que
 *   ya existen: conservan su disponibilidad manual, D-74);
 * - la acción `INVENTARIO_AJUSTADO` en `accion_auditoria`, antes de
 *   `PAGO_VERIFICADO` para que el orden coincida con `ACCIONES_AUDITORIA`.
 *
 * `down()` quita todo lo anterior. Nunca borra datos: si ya hay stock
 * registrado, movimientos o filas `INVENTARIO_AJUSTADO` en la bitácora, falla
 * y toda la reversión se deshace.
 */
export class CrearTablasInventario1795600000001 implements MigrationInterface {
  name = 'CrearTablasInventario1795600000001';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "existencias" (
        "id_producto" uuid NOT NULL,
        "cantidad" integer NOT NULL,
        "pendiente_reposicion" boolean NOT NULL DEFAULT false,
        "fecha_reposicion" date,
        "actualizado_en" TIMESTAMP WITH TIME ZONE NOT NULL,
        CONSTRAINT "ck_existencias_fecha_reposicion" CHECK (fecha_reposicion IS NULL OR pendiente_reposicion),
        CONSTRAINT "ck_existencias_cantidad" CHECK (cantidad >= 0 AND cantidad <= 99999),
        CONSTRAINT "pk_existencias" PRIMARY KEY ("id_producto")
      )`,
    );
    await queryRunner.query(
      `ALTER TABLE "existencias" ADD CONSTRAINT "fk_existencias_producto" FOREIGN KEY ("id_producto") REFERENCES "productos"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );

    await queryRunner.query(
      `CREATE TABLE "movimientos_inventario" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "id_producto" uuid NOT NULL,
        "cantidad_anterior" integer,
        "cantidad_nueva" integer NOT NULL,
        "motivo" character varying(20) NOT NULL,
        "nota" character varying(200),
        "id_usuario" uuid NOT NULL,
        "creado_en" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "ck_movimientos_inventario_nota" CHECK (motivo <> 'OTRO' OR nota IS NOT NULL),
        CONSTRAINT "ck_movimientos_inventario_motivo" CHECK (motivo IN ('REPOSICION', 'CORRECCION_CONTEO', 'DANADO_VENCIDO', 'OTRO')),
        CONSTRAINT "ck_movimientos_inventario_cantidades" CHECK (cantidad_nueva >= 0 AND (cantidad_anterior IS NULL OR cantidad_anterior >= 0)),
        CONSTRAINT "pk_movimientos_inventario" PRIMARY KEY ("id")
      )`,
    );
    await queryRunner.query(
      `CREATE INDEX "ix_movimientos_inventario_producto_fecha" ON "movimientos_inventario" ("id_producto", "creado_en")`,
    );
    await queryRunner.query(
      `ALTER TABLE "movimientos_inventario" ADD CONSTRAINT "fk_movimientos_inventario_producto" FOREIGN KEY ("id_producto") REFERENCES "productos"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "movimientos_inventario" ADD CONSTRAINT "fk_movimientos_inventario_usuario" FOREIGN KEY ("id_usuario") REFERENCES "usuarios"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );

    await queryRunner.query(
      `ALTER TABLE "productos" ADD "disponibilidad_automatica" boolean NOT NULL DEFAULT false`,
    );
    await queryRunner.query(
      `ALTER TYPE "accion_auditoria" ADD VALUE IF NOT EXISTS 'INVENTARIO_AJUSTADO' BEFORE 'PAGO_VERIFICADO'`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    const [{ existencias, movimientos, registros }] = (await queryRunner.query(
      `SELECT
        (SELECT count(*) FROM "existencias") AS existencias,
        (SELECT count(*) FROM "movimientos_inventario") AS movimientos,
        (SELECT count(*) FROM "auditoria" WHERE "accion"::text = 'INVENTARIO_AJUSTADO') AS registros`,
    )) as { existencias: string; movimientos: string; registros: string }[];
    if (
      Number(existencias) > 0 ||
      Number(movimientos) > 0 ||
      Number(registros) > 0
    ) {
      throw new Error(
        'No se puede revertir: ya hay stock registrado, movimientos o registros INVENTARIO_AJUSTADO en la bitácora, y nunca se borran.',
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
      .filter((valor) => valor !== 'INVENTARIO_AJUSTADO')
      .map((valor) => `'${valor}'`)
      .join(', ');
    await queryRunner.query(
      `ALTER TYPE "accion_auditoria" RENAME TO "accion_auditoria_anterior"`,
    );
    await queryRunner.query(
      `CREATE TYPE "accion_auditoria" AS ENUM (${lista})`,
    );
    await queryRunner.query(
      `ALTER TABLE "auditoria" ALTER COLUMN "accion" TYPE "accion_auditoria" USING "accion"::text::"accion_auditoria"`,
    );
    await queryRunner.query(`DROP TYPE "accion_auditoria_anterior"`);

    await queryRunner.query(
      `ALTER TABLE "productos" DROP COLUMN "disponibilidad_automatica"`,
    );
    await queryRunner.query(`DROP TABLE "movimientos_inventario"`);
    await queryRunner.query(`DROP TABLE "existencias"`);
  }
}
