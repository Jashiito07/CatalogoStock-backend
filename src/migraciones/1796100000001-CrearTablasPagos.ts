import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Pagos por transferencia (F7; contrato pagos.md; D-120 a D-122).
 *
 * `up()` es aditiva:
 * - `cuentas_bancarias`: hasta 3 cuentas del Vendedor para recibir transferencias (D-120);
 * - `pagos`: un registro por intento (PA-05), con el nombre, el tipo y el tamaño del comprobante
 *   guardado en la carpeta privada del servidor (PA-13, RNF-04).
 *
 * `down()` lo quita. Si ya hay pagos, falla y no deshace nada.
 */
export class CrearTablasPagos1796100000001 implements MigrationInterface {
  name = 'CrearTablasPagos1796100000001';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "cuentas_bancarias" (
        "id" uuid NOT NULL,
        "id_vendedor" uuid NOT NULL,
        "orden" smallint NOT NULL,
        "banco" character varying(60) NOT NULL,
        "tipo" character varying(10) NOT NULL,
        "numero" character varying(20) NOT NULL,
        "titular" character varying(80) NOT NULL,
        "identificacion" character varying(13) NOT NULL,
        CONSTRAINT "pk_cuentas_bancarias" PRIMARY KEY ("id"),
        CONSTRAINT "uq_cuentas_bancarias_orden" UNIQUE ("id_vendedor", "orden"),
        CONSTRAINT "ck_cuentas_bancarias_tipo" CHECK (tipo IN ('AHORROS', 'CORRIENTE')),
        CONSTRAINT "ck_cuentas_bancarias_orden" CHECK (orden BETWEEN 0 AND 2),
        CONSTRAINT "fk_cuentas_bancarias_vendedor" FOREIGN KEY ("id_vendedor") REFERENCES "usuarios"("id") ON DELETE CASCADE
      )`);
    await queryRunner.query(`
      CREATE TABLE "pagos" (
        "id" uuid NOT NULL,
        "id_pedido" uuid NOT NULL,
        "id_cliente" uuid NOT NULL,
        "id_vendedor" uuid NOT NULL,
        "id_cambio" uuid NOT NULL,
        "metodo" character varying(20) NOT NULL,
        "estado" character varying(15) NOT NULL,
        "monto" numeric(7,2) NOT NULL,
        "total_pedido" numeric(9,2) NOT NULL,
        "fecha" date NOT NULL,
        "referencia" character varying(40) NOT NULL,
        "archivo_comprobante" character varying(45) NOT NULL,
        "tipo_comprobante" character varying(20) NOT NULL,
        "tamanio_comprobante" integer NOT NULL,
        "motivo_rechazo" character varying(300),
        "creado_en" TIMESTAMP WITH TIME ZONE NOT NULL,
        "revisado_por" uuid,
        "revisado_en" TIMESTAMP WITH TIME ZONE,
        CONSTRAINT "pk_pagos" PRIMARY KEY ("id"),
        CONSTRAINT "uq_pagos_id_cambio" UNIQUE ("id_cambio"),
        CONSTRAINT "ck_pagos_metodo" CHECK (metodo IN ('TRANSFERENCIA')),
        CONSTRAINT "ck_pagos_estado" CHECK (estado IN ('EN_REVISION', 'CONFIRMADO', 'RECHAZADO')),
        CONSTRAINT "ck_pagos_monto" CHECK (monto > 0),
        CONSTRAINT "ck_pagos_tipo_comprobante" CHECK (tipo_comprobante IN ('image/jpeg', 'image/png', 'application/pdf')),
        CONSTRAINT "ck_pagos_revision" CHECK ((estado = 'EN_REVISION') = (revisado_en IS NULL) AND (estado = 'RECHAZADO') = (motivo_rechazo IS NOT NULL)),
        CONSTRAINT "fk_pagos_pedido" FOREIGN KEY ("id_pedido") REFERENCES "pedidos"("id"),
        CONSTRAINT "fk_pagos_cliente" FOREIGN KEY ("id_cliente") REFERENCES "usuarios"("id"),
        CONSTRAINT "fk_pagos_vendedor" FOREIGN KEY ("id_vendedor") REFERENCES "usuarios"("id"),
        CONSTRAINT "fk_pagos_revisado_por" FOREIGN KEY ("revisado_por") REFERENCES "usuarios"("id")
      )`);
    await queryRunner.query(`CREATE INDEX "ix_pagos_pedido" ON "pagos" ("id_pedido", "creado_en")`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    const [{ pagos }] = (await queryRunner.query(`SELECT count(*)::int AS pagos FROM "pagos"`)) as { pagos: number }[];
    if (pagos > 0) {
      throw new Error('Hay pagos registrados: no se puede revertir sin perder datos.');
    }
    await queryRunner.query(`DROP TABLE "pagos"`);
    await queryRunner.query(`DROP TABLE "cuentas_bancarias"`);
  }
}
