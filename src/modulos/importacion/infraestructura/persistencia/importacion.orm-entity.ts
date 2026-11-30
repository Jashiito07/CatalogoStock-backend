import {
  Check,
  Column,
  Entity,
  ForeignKey,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';
import type { EstadoFotos } from '../../dominio/foto-propuesta.js';
import {
  ESTADOS_IMPORTACION,
  type EstadoImportacion,
} from '../../dominio/importacion.js';

/**
 * Tabla `importaciones_producto` (RF-PRO-01, D-49, D-57). Migraciones:
 * CrearTablasImportacionProducto y AgregarCodigoProductoYCicloImportacion.
 *
 * - El PDF no se guarda; `huella` es su SHA-256 en hexadecimal y es única por
 *   Vendedor (idempotencia: el mismo archivo no se procesa dos veces; D-60: el
 *   PDF de dos Vendedores no choca). Al eliminar la importación la huella se libera.
 * - `id_vendedor` (D-60, migración AgregarIdVendedorProductosEImportaciones):
 *   Vendedor dueño; clave foránea a `usuarios` por nombre de tabla. Nunca se
 *   expone en la API.
 * - La clave foránea a `marcas` se declara por nombre de tabla (este módulo no
 *   importa la entidad de otro) y no borra en cascada.
 * - `estado` (D-57): `VIGENTE` (la más reciente de su marca; el índice único
 *   parcial impide dos por Vendedor y marca) o `ARCHIVADA`, con `archivada_en`. A los 6
 *   meses calendario de `archivada_en` se elimina sola.
 * - `estado_fotos` y `fotos_propuestas` (D-64, migración AgregarFotosBorradores):
 *   recorte de las fotos propuestas (`PROCESANDO`, `LISTA`, `FALLIDA`; `NULL` si
 *   nunca se procesó) y cuántos borradores quedaron con foto.
 */
@Entity('importaciones_producto')
@ForeignKey('marcas', ['idMarca'], ['id'], {
  name: 'fk_importaciones_producto_marca',
})
@ForeignKey('usuarios', ['idVendedor'], ['id'], {
  name: 'fk_importaciones_producto_vendedor',
})
@Index('ix_importaciones_producto_id_vendedor', ['idVendedor'])
@Index('uq_importaciones_producto_huella', ['idVendedor', 'huella'], {
  unique: true,
})
@Index(
  'uq_importaciones_producto_vigente_marca',
  ['idVendedor', 'idMarca'],
  {
    unique: true,
    where: `"estado" = 'VIGENTE'`,
  },
)
@Check('ck_importaciones_producto_huella', `huella ~ '^[0-9a-f]{64}$'`)
@Check('ck_importaciones_producto_paginas', 'paginas > 0')
@Check(
  'ck_importaciones_producto_archivada',
  `(estado = 'ARCHIVADA') = (archivada_en IS NOT NULL)`,
)
@Check(
  'ck_importaciones_producto_estado_fotos',
  `estado_fotos IS NULL OR estado_fotos IN ('PROCESANDO', 'LISTA', 'FALLIDA')`,
)
@Check(
  'ck_importaciones_producto_fotos_propuestas',
  'fotos_propuestas IS NULL OR fotos_propuestas >= 0',
)
export class ImportacionOrmEntity {
  /** El id lo genera la aplicación; la columna conserva el valor por defecto. */
  @PrimaryGeneratedColumn('uuid', {
    primaryKeyConstraintName: 'pk_importaciones_producto',
  })
  id: string;

  @Column({ name: 'nombre_archivo', type: 'varchar', length: 120 })
  nombreArchivo: string;

  @Column({ type: 'varchar', length: 64 })
  huella: string;

  @Column({ name: 'id_vendedor', type: 'uuid' })
  idVendedor: string;

  @Column({ name: 'id_marca', type: 'uuid' })
  idMarca: string;

  @Column({ type: 'integer' })
  paginas: number;

  @Column({
    type: 'enum',
    enum: ESTADOS_IMPORTACION,
    enumName: 'estado_importacion',
    default: 'VIGENTE',
  })
  estado: EstadoImportacion;

  @Column({ name: 'archivada_en', type: 'timestamptz', nullable: true })
  archivadaEn: Date | null;

  @Column({ name: 'estado_fotos', type: 'varchar', length: 12, nullable: true })
  estadoFotos: EstadoFotos | null;

  @Column({ name: 'fotos_propuestas', type: 'integer', nullable: true })
  fotosPropuestas: number | null;

  @Column({
    name: 'fecha_creacion',
    type: 'timestamptz',
    default: () => 'now()',
  })
  fechaCreacion: Date;
}
