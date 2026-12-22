import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Observaciones del 22-12-2026 (D-182 a D-184).
 *
 * `up()`:
 * - `usuarios.clave_propia` (D-183): `false` solo en las cuentas que nacieron con Google (el correo quedó
 *   verificado en el mismo instante del registro) y que nunca crearon ni cambiaron su clave.
 * - `usuarios.telefono` admite números de otros países en E.164 (D-184); los de Ecuador siguen siendo celulares.
 * - `lineas_pedido.regalo` (D-182) y los datos de quien recibe en `pedidos` (D-184), vacíos en lo que ya existe.
 *
 * `down()` lo quita; falla si ya hay cuentas con teléfono de otro país, para no perder datos.
 */
export class AgregarClavePropiaTelefonosYRegalos1797200000001 implements MigrationInterface {
  name = 'AgregarClavePropiaTelefonosYRegalos1797200000001';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "usuarios" ADD "clave_propia" boolean NOT NULL DEFAULT true`);
    await queryRunner.query(`
      UPDATE "usuarios" u SET "clave_propia" = false
      WHERE u.google_sub IS NOT NULL
        AND u.correo_verificado_en = u.fecha_creacion
        AND NOT EXISTS (
          SELECT 1 FROM "auditoria" a
          WHERE a.accion IN ('CLAVE_CAMBIADA', 'CLAVE_RESTABLECIDA') AND a.id_entidad::text = u.id::text
        )`);
    await queryRunner.query(`ALTER TABLE "usuarios" DROP CONSTRAINT "ck_usuarios_telefono_celular_ecuador"`);
    await queryRunner.query(`ALTER TABLE "usuarios" ALTER COLUMN "telefono" TYPE character varying(16)`);
    await queryRunner.query(
      `ALTER TABLE "usuarios" ADD CONSTRAINT "ck_usuarios_telefono" CHECK (telefono ~ '^\\+5939[0-9]{8}$' OR (telefono ~ '^\\+[1-9][0-9]{7,14}$' AND telefono !~ '^\\+593') OR (eliminado_en IS NOT NULL AND telefono ~ '^\\+000[0-9]{9}$'))`,
    );
    await queryRunner.query(`ALTER TABLE "lineas_pedido" ADD "regalo" character varying(200)`);
    await queryRunner.query(
      `ALTER TABLE "pedidos" ADD "destinatario_nombre" character varying(100), ADD "destinatario_telefono" character varying(13), ADD "destinatario_ciudad" character varying(80)`,
    );
    await queryRunner.query(
      `ALTER TABLE "pedidos" ADD CONSTRAINT "ck_pedidos_destinatario" CHECK (num_nonnulls(destinatario_nombre, destinatario_telefono, destinatario_ciudad) IN (0, 3) AND (destinatario_telefono IS NULL OR destinatario_telefono ~ '^\\+5939[0-9]{8}$'))`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "usuarios" DROP CONSTRAINT "ck_usuarios_telefono"`);
    await queryRunner.query(
      `ALTER TABLE "usuarios" ADD CONSTRAINT "ck_usuarios_telefono_celular_ecuador" CHECK (telefono ~ '^\\+5939[0-9]{8}$' OR (eliminado_en IS NOT NULL AND telefono ~ '^\\+000[0-9]{9}$'))`,
    );
    await queryRunner.query(`ALTER TABLE "usuarios" ALTER COLUMN "telefono" TYPE character varying(13)`);
    await queryRunner.query(`ALTER TABLE "usuarios" DROP COLUMN "clave_propia"`);
    await queryRunner.query(`ALTER TABLE "lineas_pedido" DROP COLUMN "regalo"`);
    await queryRunner.query(`ALTER TABLE "pedidos" DROP CONSTRAINT "ck_pedidos_destinatario"`);
    await queryRunner.query(
      `ALTER TABLE "pedidos" DROP COLUMN "destinatario_nombre", DROP COLUMN "destinatario_telefono", DROP COLUMN "destinatario_ciudad"`,
    );
  }
}
