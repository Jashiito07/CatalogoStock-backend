import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Informe mensual de ventas (D-200): cuándo se entregó cada pedido y de qué marca es cada producto vendido (el
 * catálogo del que salió se puede eliminar después).
 *
 * `up()` no borra nada: agrega dos columnas que admiten NULL y completa lo que ya se sabe. La fecha sale de la
 * bitácora y, si no está, de la última actualización del pedido. Una línea sin producto ni catálogo queda sin marca.
 */
export class AgregarFechaEntregaYMarcaLinea1797700000001 implements MigrationInterface {
  name = 'AgregarFechaEntregaYMarcaLinea1797700000001';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "pedidos" ADD "entregado_en" TIMESTAMP WITH TIME ZONE`);
    await queryRunner.query(
      `UPDATE "pedidos" p SET "entregado_en" = COALESCE((SELECT max(a.fecha) FROM "auditoria" a WHERE a.id_entidad = p.id AND a.accion = 'PEDIDO_ESTADO_CAMBIADO' AND a.detalle->>'estadoNuevo' = 'ENTREGADO'), p.actualizado_en) WHERE p.estado = 'ENTREGADO'`,
    );
    await queryRunner.query(
      `ALTER TABLE "pedidos" ADD CONSTRAINT "ck_pedidos_entregado_en" CHECK (entregado_en IS NULL OR estado = 'ENTREGADO')`,
    );
    await queryRunner.query(`CREATE INDEX "ix_pedidos_entregados" ON "pedidos" ("id_vendedor", "entregado_en")`);
    await queryRunner.query(`ALTER TABLE "lineas_pedido" ADD "id_marca" uuid`);
    await queryRunner.query(
      `UPDATE "lineas_pedido" l SET "id_marca" = COALESCE((SELECT p.id_marca FROM "productos" p WHERE p.id = l.id_producto), (SELECT c.marca_id FROM "catalogos" c WHERE c.id = l.id_catalogo))`,
    );
    await queryRunner.query(
      `ALTER TABLE "lineas_pedido" ADD CONSTRAINT "fk_lineas_pedido_marca" FOREIGN KEY ("id_marca") REFERENCES "marcas"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "lineas_pedido" DROP CONSTRAINT "fk_lineas_pedido_marca"`);
    await queryRunner.query(`ALTER TABLE "lineas_pedido" DROP COLUMN "id_marca"`);
    await queryRunner.query(`DROP INDEX "ix_pedidos_entregados"`);
    await queryRunner.query(`ALTER TABLE "pedidos" DROP CONSTRAINT "ck_pedidos_entregado_en"`);
    await queryRunner.query(`ALTER TABLE "pedidos" DROP COLUMN "entregado_en"`);
  }
}
