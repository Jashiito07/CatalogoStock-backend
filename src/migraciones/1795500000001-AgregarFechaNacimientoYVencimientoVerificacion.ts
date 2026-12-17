import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Datos personales del Cliente (contrato perfil-cliente; D-71, D-72, D-73).
 *
 * `up()` es aditiva:
 * - `usuarios.fecha_nacimiento` (`date`, NULL) con una restricción que impide
 *   una fecha futura (D-72);
 * - `usuarios.limite_verificacion_correo` (`timestamptz`, NULL) (D-73). Los
 *   Clientes vigentes que aún no verificaron su correo reciben
 *   `now() + 30 días`: las cuentas que ya existían tienen 30 días desde el
 *   despliegue;
 * - la acción `USUARIO_ACTUALIZADO` en `accion_auditoria`, antes de
 *   `CATALOGO_PUBLICADO` para que el orden coincida con `ACCIONES_AUDITORIA`.
 *
 * `down()` quita las columnas y la acción. Nunca borra la bitácora: si ya hay
 * filas `USUARIO_ACTUALIZADO`, falla y toda la reversión se deshace.
 */
export class AgregarFechaNacimientoYVencimientoVerificacion1795500000001 implements MigrationInterface {
  name = 'AgregarFechaNacimientoYVencimientoVerificacion1795500000001';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "usuarios" ADD "fecha_nacimiento" date`,
    );
    await queryRunner.query(
      `ALTER TABLE "usuarios" ADD CONSTRAINT "ck_usuarios_fecha_nacimiento_pasada" CHECK (fecha_nacimiento IS NULL OR fecha_nacimiento <= CURRENT_DATE)`,
    );
    await queryRunner.query(
      `ALTER TABLE "usuarios" ADD "limite_verificacion_correo" TIMESTAMP WITH TIME ZONE`,
    );
    await queryRunner.query(
      `UPDATE "usuarios" SET "limite_verificacion_correo" = now() + interval '30 days'
       WHERE "rol" = 'CLIENTE' AND "eliminado_en" IS NULL AND "correo_verificado_en" IS NULL`,
    );
    await queryRunner.query(
      `ALTER TYPE "accion_auditoria" ADD VALUE IF NOT EXISTS 'USUARIO_ACTUALIZADO' BEFORE 'CATALOGO_PUBLICADO'`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    const conteo = (await queryRunner.query(
      `SELECT count(*) AS total FROM "auditoria" WHERE "accion"::text = 'USUARIO_ACTUALIZADO'`,
    )) as { total: string }[];
    if (Number(conteo[0]?.total ?? 0) > 0) {
      throw new Error(
        'No se puede revertir: la bitácora ya tiene registros USUARIO_ACTUALIZADO y nunca se borra.',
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
      .filter((valor) => valor !== 'USUARIO_ACTUALIZADO')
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
    await queryRunner.query(
      `ALTER TABLE "usuarios" DROP COLUMN "limite_verificacion_correo"`,
    );
    await queryRunner.query(
      `ALTER TABLE "usuarios" DROP CONSTRAINT "ck_usuarios_fecha_nacimiento_pasada"`,
    );
    await queryRunner.query(`ALTER TABLE "usuarios" DROP COLUMN "fecha_nacimiento"`);
  }
}
