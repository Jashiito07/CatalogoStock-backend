import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Ingreso con Google y mayoría de edad (contrato google-y-verificacion; D-83,
 * D-85).
 *
 * `up()` es aditiva:
 * - `usuarios.google_sub` (`varchar(255)`, NULL): cuenta de Google vinculada,
 *   única cuando existe;
 * - `usuarios.mayoria_edad_declarada_en` (`timestamptz`, NULL): cuándo el
 *   Cliente declaró ser mayor de edad. Las cuentas anteriores quedan en NULL.
 *
 * `down()` las quita. Nunca borra datos: si ya hay cuentas vinculadas a Google
 * o declaraciones guardadas, falla y toda la reversión se deshace.
 */
export class AgregarGoogleYMayoriaEdad1795700000001 implements MigrationInterface {
  name = 'AgregarGoogleYMayoriaEdad1795700000001';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "usuarios" ADD "google_sub" character varying(255)`,
    );
    await queryRunner.query(
      `ALTER TABLE "usuarios" ADD "mayoria_edad_declarada_en" TIMESTAMP WITH TIME ZONE`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "uq_usuarios_google_sub" ON "usuarios" ("google_sub") WHERE "google_sub" IS NOT NULL`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    const [{ total }] = (await queryRunner.query(
      `SELECT count(*) AS total FROM "usuarios"
       WHERE "google_sub" IS NOT NULL OR "mayoria_edad_declarada_en" IS NOT NULL`,
    )) as { total: string }[];
    if (Number(total) > 0) {
      throw new Error(
        'No se puede revertir: ya hay cuentas vinculadas a Google o declaraciones de mayoría de edad, y nunca se borran.',
      );
    }
    await queryRunner.query(`DROP INDEX "uq_usuarios_google_sub"`);
    await queryRunner.query(
      `ALTER TABLE "usuarios" DROP COLUMN "mayoria_edad_declarada_en"`,
    );
    await queryRunner.query(`ALTER TABLE "usuarios" DROP COLUMN "google_sub"`);
  }
}
