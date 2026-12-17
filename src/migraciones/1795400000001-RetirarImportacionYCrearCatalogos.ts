import type { MigrationInterface, QueryRunner } from 'typeorm';

/** Acciones nuevas de la bitácora (contrato de catálogos, D-65). */
const ACCIONES_NUEVAS = ['CATALOGO_PUBLICADO', 'CATALOGO_ELIMINADO'] as const;

const ENTIDADES_NUEVAS = ['CATALOGO'] as const;

/** Catálogos anteriores de la bitácora, para `down()`. */
const ACCIONES_ANTERIORES = [
  'USUARIO_REGISTRADO',
  'VENDEDOR_CREADO',
  'SESION_INICIADA',
  'SESION_FALLIDA',
  'SESION_CERRADA',
  'SESION_REUTILIZACION_DETECTADA',
  'ACCESO_DENEGADO',
  'CODIGO_RECUPERACION_GENERADO',
  'CLAVE_RESTABLECIDA',
  'RECUPERACION_FALLIDA',
  'CLAVE_CAMBIADA',
  'CORREO_VERIFICADO',
  'CODIGO_CORREO_ENVIADO',
  'SOLICITUD_RECUPERACION_IGNORADA',
  'CLIENTE_DESACTIVADO',
  'CLIENTE_REACTIVADO',
  'MARCA_CREADA',
  'MARCA_ACTUALIZADA',
  'PRODUCTO_CREADO',
  'PRODUCTO_ACTUALIZADO',
  'PRODUCTO_ELIMINADO',
  'IMAGEN_AGREGADA',
  'IMAGEN_ELIMINADA',
  'IMPORTACION_CREADA',
  'BORRADORES_APROBADOS',
  'BORRADORES_DESCARTADOS',
  'IMPORTACION_ELIMINADA',
  'CUENTA_ELIMINADA',
  'PERFIL_VENDEDOR_ACTUALIZADO',
  'PAGO_VERIFICADO',
  'PEDIDO_ESTADO_CAMBIADO',
] as const;

const ENTIDADES_ANTERIORES = [
  'USUARIO',
  'SESION',
  'MARCA',
  'PRODUCTO',
  'IMPORTACION',
  'PEDIDO',
  'PAGO',
] as const;

function lista(valores: readonly string[]): string {
  return valores.map((valor) => `'${valor}'`).join(', ');
}

/**
 * Catálogos en PDF y retiro de la importación (D-65; contrato `catalogos`).
 *
 * `up()`:
 * 1. Elimina `borradores_producto` e `importaciones_producto` (vacías desde
 *    el 2026-12-01, con respaldo verificado) y sus tipos propios
 *    (`estado_borrador`, `disponibilidad_borrador`, `estado_importacion`).
 *    Si alguna todavía tiene filas, **falla sin cambiar nada**: esta migración
 *    nunca borra datos de importación.
 * 2. Crea la tabla `catalogos` (solo la ficha; el PDF vive en el
 *    almacenamiento de archivos) con el enumerado `estado_catalogo`, claves
 *    foráneas a `usuarios` y `marcas`, `CHECK` de tamaño, ruta y archivado, y
 *    el índice único parcial: un solo `VIGENTE` por Vendedor y marca.
 * 3. Bitácora: acciones `CATALOGO_PUBLICADO` y `CATALOGO_ELIMINADO` (antes de
 *    `PAGO_VERIFICADO`) y entidad `CATALOGO` (antes de `PEDIDO`), para que el
 *    orden de los tipos coincida con `ACCIONES_AUDITORIA` y
 *    `ENTIDADES_AUDITORIA`. Las acciones `IMPORTACION_*`, `BORRADORES_*` y la
 *    entidad `IMPORTACION` se **conservan** por los registros históricos.
 *
 * `down()`:
 * - Recrea los tipos de la bitácora sin los valores nuevos. Nunca borra la
 *   bitácora: si ya hay filas con `CATALOGO_*` o `CATALOGO`, la conversión
 *   falla y toda la reversión se deshace (como en las migraciones anteriores).
 * - Borra `catalogos` (la ficha; los PDF del disco no se tocan).
 * - Recrea **vacías** las tablas de importación con su estructura final
 *   (migraciones 1794900000001, 1795000000001, 1795100000002 y
 *   1795300000001); los datos borrados antes de esta migración no vuelven.
 */
export class RetirarImportacionYCrearCatalogos1795400000001 implements MigrationInterface {
  name = 'RetirarImportacionYCrearCatalogos1795400000001';

  async up(queryRunner: QueryRunner): Promise<void> {
    // 1. Retiro de la importación (solo si ya está vacía).
    const [{ importaciones, borradores }] = (await queryRunner.query(`
      SELECT (SELECT count(*)::int FROM "importaciones_producto") AS importaciones,
             (SELECT count(*)::int FROM "borradores_producto") AS borradores
    `)) as { importaciones: number; borradores: number }[];
    if (importaciones + borradores > 0) {
      throw new Error(
        'No se puede retirar la importación: importaciones_producto o borradores_producto todavía tienen filas. Respáldelas y vacíelas antes de migrar (D-65).',
      );
    }
    await queryRunner.query(`DROP TABLE "borradores_producto"`);
    await queryRunner.query(`DROP TABLE "importaciones_producto"`);
    await queryRunner.query(`DROP TYPE "disponibilidad_borrador"`);
    await queryRunner.query(`DROP TYPE "estado_borrador"`);
    await queryRunner.query(`DROP TYPE "estado_importacion"`);

    // 2. Tabla de catálogos.
    await queryRunner.query(
      `CREATE TYPE "estado_catalogo" AS ENUM('VIGENTE', 'ARCHIVADO')`,
    );
    await queryRunner.query(`
      CREATE TABLE "catalogos" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "id_vendedor" uuid NOT NULL,
        "marca_id" uuid NOT NULL,
        "nombre" character varying(80) NOT NULL,
        "ruta_archivo" character varying(80) NOT NULL,
        "tamanio_bytes" integer NOT NULL,
        "estado" "estado_catalogo" NOT NULL DEFAULT 'VIGENTE',
        "creado_en" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "archivado_en" TIMESTAMP WITH TIME ZONE,
        CONSTRAINT "pk_catalogos" PRIMARY KEY ("id"),
        CONSTRAINT "ck_catalogos_tamanio" CHECK (tamanio_bytes > 0),
        CONSTRAINT "ck_catalogos_ruta_archivo" CHECK (ruta_archivo ~ '^catalogos/[0-9a-f-]{36}[.]pdf$'),
        CONSTRAINT "ck_catalogos_archivado" CHECK ((estado = 'ARCHIVADO') = (archivado_en IS NOT NULL))
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "ix_catalogos_id_vendedor" ON "catalogos" ("id_vendedor")`,
    );
    await queryRunner.query(
      `CREATE INDEX "ix_catalogos_marca_id" ON "catalogos" ("marca_id")`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "uq_catalogos_ruta_archivo" ON "catalogos" ("ruta_archivo")`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "uq_catalogos_vigente_marca" ON "catalogos" ("id_vendedor", "marca_id") WHERE "estado" = 'VIGENTE'`,
    );
    await queryRunner.query(
      `ALTER TABLE "catalogos" ADD CONSTRAINT "fk_catalogos_vendedor" FOREIGN KEY ("id_vendedor") REFERENCES "usuarios"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "catalogos" ADD CONSTRAINT "fk_catalogos_marca" FOREIGN KEY ("marca_id") REFERENCES "marcas"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );

    // 3. Bitácora.
    for (const accion of ACCIONES_NUEVAS) {
      await queryRunner.query(
        `ALTER TYPE "accion_auditoria" ADD VALUE IF NOT EXISTS '${accion}' BEFORE 'PAGO_VERIFICADO'`,
      );
    }
    for (const entidad of ENTIDADES_NUEVAS) {
      await queryRunner.query(
        `ALTER TYPE "entidad_auditoria" ADD VALUE IF NOT EXISTS '${entidad}' BEFORE 'PEDIDO'`,
      );
    }
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    // 3. Bitácora: recrea los enumerados sin los valores nuevos.
    await this.recrearTipo(
      queryRunner,
      'accion_auditoria',
      'accion',
      ACCIONES_ANTERIORES,
    );
    await this.recrearTipo(
      queryRunner,
      'entidad_auditoria',
      'entidad',
      ENTIDADES_ANTERIORES,
    );

    // 2. Tabla de catálogos.
    await queryRunner.query(
      `ALTER TABLE "catalogos" DROP CONSTRAINT "fk_catalogos_marca"`,
    );
    await queryRunner.query(
      `ALTER TABLE "catalogos" DROP CONSTRAINT "fk_catalogos_vendedor"`,
    );
    await queryRunner.query(`DROP INDEX "uq_catalogos_vigente_marca"`);
    await queryRunner.query(`DROP INDEX "uq_catalogos_ruta_archivo"`);
    await queryRunner.query(`DROP INDEX "ix_catalogos_marca_id"`);
    await queryRunner.query(`DROP INDEX "ix_catalogos_id_vendedor"`);
    await queryRunner.query(`DROP TABLE "catalogos"`);
    await queryRunner.query(`DROP TYPE "estado_catalogo"`);

    // 1. Tablas de importación, vacías, con su estructura final.
    await queryRunner.query(
      `CREATE TYPE "estado_borrador" AS ENUM('PENDIENTE', 'APROBADO', 'DESCARTADO')`,
    );
    await queryRunner.query(
      `CREATE TYPE "disponibilidad_borrador" AS ENUM('DISPONIBLE', 'AGOTADO', 'PENDIENTE_REPOSICION')`,
    );
    await queryRunner.query(
      `CREATE TYPE "estado_importacion" AS ENUM('VIGENTE', 'ARCHIVADA')`,
    );
    await queryRunner.query(`
      CREATE TABLE "importaciones_producto" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "nombre_archivo" character varying(120) NOT NULL,
        "huella" character varying(64) NOT NULL,
        "id_marca" uuid NOT NULL,
        "paginas" integer NOT NULL,
        "fecha_creacion" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "estado" "estado_importacion" NOT NULL DEFAULT 'VIGENTE',
        "archivada_en" TIMESTAMP WITH TIME ZONE,
        "id_vendedor" uuid NOT NULL,
        "estado_fotos" character varying(12) NULL,
        "fotos_propuestas" integer NULL,
        CONSTRAINT "pk_importaciones_producto" PRIMARY KEY ("id"),
        CONSTRAINT "ck_importaciones_producto_huella" CHECK (huella ~ '^[0-9a-f]{64}$'),
        CONSTRAINT "ck_importaciones_producto_paginas" CHECK (paginas > 0),
        CONSTRAINT "ck_importaciones_producto_archivada" CHECK ((estado = 'ARCHIVADA') = (archivada_en IS NOT NULL)),
        CONSTRAINT "ck_importaciones_producto_estado_fotos" CHECK (estado_fotos IS NULL OR estado_fotos IN ('PROCESANDO', 'LISTA', 'FALLIDA')),
        CONSTRAINT "ck_importaciones_producto_fotos_propuestas" CHECK (fotos_propuestas IS NULL OR fotos_propuestas >= 0)
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX "uq_importaciones_producto_huella" ON "importaciones_producto" ("id_vendedor", "huella")`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "uq_importaciones_producto_vigente_marca" ON "importaciones_producto" ("id_vendedor", "id_marca") WHERE "estado" = 'VIGENTE'`,
    );
    await queryRunner.query(
      `CREATE INDEX "ix_importaciones_producto_id_vendedor" ON "importaciones_producto" ("id_vendedor")`,
    );
    await queryRunner.query(
      `ALTER TABLE "importaciones_producto" ADD CONSTRAINT "fk_importaciones_producto_marca" FOREIGN KEY ("id_marca") REFERENCES "marcas"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "importaciones_producto" ADD CONSTRAINT "fk_importaciones_producto_vendedor" FOREIGN KEY ("id_vendedor") REFERENCES "usuarios"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(`
      CREATE TABLE "borradores_producto" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "id_importacion" uuid NOT NULL,
        "pagina" integer NOT NULL,
        "posicion" integer NOT NULL,
        "codigo" character varying(20),
        "nombre" character varying(120) NOT NULL,
        "nombre_busqueda" character varying(480) NOT NULL,
        "descripcion" character varying(2000),
        "precio" numeric(7,2),
        "precio_normal" numeric(7,2),
        "id_marca" uuid NOT NULL,
        "disponibilidad" "disponibilidad_borrador" NOT NULL DEFAULT 'DISPONIBLE',
        "estado" "estado_borrador" NOT NULL DEFAULT 'PENDIENTE',
        "advertencias" character varying(20) array NOT NULL DEFAULT '{}',
        "id_producto" uuid,
        "fecha_creacion" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "fecha_actualizacion" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "ruta_foto" character varying(80) NULL,
        "foto_heredada" boolean NOT NULL DEFAULT false,
        CONSTRAINT "pk_borradores_producto" PRIMARY KEY ("id"),
        CONSTRAINT "ck_borradores_producto_pagina" CHECK (pagina >= 1),
        CONSTRAINT "ck_borradores_producto_codigo" CHECK (codigo IS NULL OR codigo ~ '^[A-Za-z0-9]{1,20}$'),
        CONSTRAINT "ck_borradores_producto_precio" CHECK (precio IS NULL OR precio > 0),
        CONSTRAINT "ck_borradores_producto_precio_normal" CHECK (precio_normal IS NULL OR precio_normal > 0),
        CONSTRAINT "ck_borradores_producto_aprobado" CHECK ((estado = 'APROBADO') = (id_producto IS NOT NULL)),
        CONSTRAINT "ck_borradores_producto_ruta_foto" CHECK (ruta_foto IS NULL OR ruta_foto ~ '^importaciones/[0-9a-f-]{36}[.]jpg$'),
        CONSTRAINT "ck_borradores_producto_foto_heredada" CHECK (ruta_foto IS NOT NULL OR foto_heredada = false)
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "ix_borradores_producto_revision" ON "borradores_producto" ("id_importacion", "estado", "pagina", "posicion")`,
    );
    await queryRunner.query(
      `CREATE INDEX "ix_borradores_producto_codigo_estado" ON "borradores_producto" ("codigo", "estado")`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "uq_borradores_producto_ruta_foto" ON "borradores_producto" ("ruta_foto")`,
    );
    await queryRunner.query(
      `ALTER TABLE "borradores_producto" ADD CONSTRAINT "fk_borradores_producto_importacion" FOREIGN KEY ("id_importacion") REFERENCES "importaciones_producto"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "borradores_producto" ADD CONSTRAINT "fk_borradores_producto_marca" FOREIGN KEY ("id_marca") REFERENCES "marcas"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "borradores_producto" ADD CONSTRAINT "fk_borradores_producto_producto" FOREIGN KEY ("id_producto") REFERENCES "productos"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
  }

  private async recrearTipo(
    queryRunner: QueryRunner,
    tipo: string,
    columna: string,
    valores: readonly string[],
  ): Promise<void> {
    await queryRunner.query(
      `ALTER TYPE "${tipo}" RENAME TO "${tipo}_anterior"`,
    );
    await queryRunner.query(
      `CREATE TYPE "${tipo}" AS ENUM (${lista(valores)})`,
    );
    await queryRunner.query(
      `ALTER TABLE "auditoria" ALTER COLUMN "${columna}" TYPE "${tipo}" USING "${columna}"::text::"${tipo}"`,
    );
    await queryRunner.query(`DROP TYPE "${tipo}_anterior"`);
  }
}
