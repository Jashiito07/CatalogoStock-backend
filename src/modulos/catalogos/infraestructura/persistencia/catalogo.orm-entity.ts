import {
  Check,
  Column,
  Entity,
  ForeignKey,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';
import {
  ESTADOS_CATALOGO,
  ESTADOS_LECTURA,
  type EstadoCatalogo,
  type EstadoLectura,
} from '../../dominio/catalogo.js';

/**
 * Tabla `catalogos` (RF-CAT-01, D-65; contrato de catálogos). Migración:
 * RetirarImportacionYCrearCatalogos.
 *
 * - Guarda solo la **ficha**; el PDF vive en el almacenamiento de archivos.
 * - `ruta_archivo`: `catalogos/<uuid>.pdf` relativa a `RUTA_ALMACENAMIENTO`;
 *   nunca la ruta completa del servidor. Única.
 * - Como máximo un `VIGENTE` por Vendedor y marca (índice único parcial).
 * - `archivado_en` tiene fecha si y solo si el estado es `ARCHIVADO`.
 * - `estado_lectura`: cómo va la lectura del PDF para el índice de códigos
 *   (D-91; migración CrearIndiceCodigosCatalogo).
 * - `estado_paginas` y `total_paginas`: las páginas como imágenes para la revista
 *   (D-119; migración AgregarPaginasCatalogo). Total solo cuando están listas.
 * - Las claves foráneas a `usuarios` y `marcas` se declaran por nombre de
 *   tabla: `catalogos` no importa entidades de otros módulos.
 */
@Entity('catalogos')
@Check(
  'ck_catalogos_paginas',
  "(estado_paginas = 'LISTA') = (total_paginas IS NOT NULL) AND (total_paginas IS NULL OR total_paginas > 0)",
)
@ForeignKey('usuarios', ['idVendedor'], ['id'], {
  name: 'fk_catalogos_vendedor',
})
@ForeignKey('marcas', ['marcaId'], ['id'], { name: 'fk_catalogos_marca' })
@Index('ix_catalogos_id_vendedor', ['idVendedor'])
@Index('ix_catalogos_marca_id', ['marcaId'])
@Index('uq_catalogos_ruta_archivo', ['rutaArchivo'], { unique: true })
@Index('uq_catalogos_vigente_marca', ['idVendedor', 'marcaId'], {
  unique: true,
  where: `"estado" = 'VIGENTE'`,
})
@Check('ck_catalogos_tamanio', 'tamanio_bytes > 0')
@Check(
  'ck_catalogos_ruta_archivo',
  `ruta_archivo ~ '^catalogos/[0-9a-f-]{36}[.]pdf$'`,
)
@Check(
  'ck_catalogos_archivado',
  `(estado = 'ARCHIVADO') = (archivado_en IS NOT NULL)`,
)
export class CatalogoOrmEntity {
  /** El id lo genera la aplicación y es también el nombre del archivo. */
  @PrimaryGeneratedColumn('uuid', { primaryKeyConstraintName: 'pk_catalogos' })
  id: string;

  @Column({ name: 'id_vendedor', type: 'uuid' })
  idVendedor: string;

  @Column({ name: 'marca_id', type: 'uuid' })
  marcaId: string;

  @Column({ type: 'varchar', length: 80 })
  nombre: string;

  @Column({ name: 'ruta_archivo', type: 'varchar', length: 80 })
  rutaArchivo: string;

  @Column({ name: 'tamanio_bytes', type: 'integer' })
  tamanioBytes: number;

  @Column({
    type: 'enum',
    enum: ESTADOS_CATALOGO,
    enumName: 'estado_catalogo',
    default: 'VIGENTE',
  })
  estado: EstadoCatalogo;

  @Column({
    name: 'estado_lectura',
    type: 'enum',
    enum: ESTADOS_LECTURA,
    enumName: 'estado_lectura_catalogo',
    default: 'PENDIENTE',
  })
  estadoLectura: EstadoLectura;

  @Column({
    name: 'estado_paginas',
    type: 'enum',
    enum: ESTADOS_LECTURA,
    enumName: 'estado_lectura_catalogo',
    default: 'PENDIENTE',
  })
  estadoPaginas: EstadoLectura;

  @Column({ name: 'total_paginas', type: 'integer', nullable: true })
  totalPaginas: number | null;

  @Column({ name: 'creado_en', type: 'timestamptz', default: () => 'now()' })
  creadoEn: Date;

  @Column({ name: 'archivado_en', type: 'timestamptz', nullable: true })
  archivadoEn: Date | null;
}
