import {
  Check,
  Column,
  Entity,
  ForeignKey,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

/**
 * Tabla `catalogo_codigos` (D-91, D-92): índice código → nombre y precio leído del PDF
 * de cada campaña, para el pedido por encargo. Migración: CrearIndiceCodigosCatalogo.
 *
 * - Un código aparece una sola vez por catálogo (índice único).
 * - `precio` y `precio_normal` son `numeric(7,2)` (dinero exacto, TypeORM los entrega
 *   como texto). `precio` puede faltar si el PDF no lo dejó leer; entonces no se pide.
 * - Al eliminar el catálogo se borra su índice (`ON DELETE CASCADE`).
 */
@Entity('catalogo_codigos')
@ForeignKey('catalogos', ['idCatalogo'], ['id'], {
  name: 'fk_catalogo_codigos_catalogo',
  onDelete: 'CASCADE',
})
@Index('uq_catalogo_codigos_codigo', ['idCatalogo', 'codigo'], { unique: true })
@Check('ck_catalogo_codigos_codigo', `codigo ~ '^[A-Z0-9]{1,20}$'`)
@Check('ck_catalogo_codigos_precio', 'precio IS NULL OR precio > 0')
@Check('ck_catalogo_codigos_ubicaciones', "jsonb_typeof(ubicaciones) = 'array'")
@Check(
  'ck_catalogo_codigos_precio_normal',
  'precio_normal IS NULL OR (precio IS NOT NULL AND precio_normal > precio)',
)
@Check('ck_catalogo_codigos_pagina', 'pagina > 0')
@Check(
  'ck_catalogo_codigos_combinacion',
  '(grupo_combinacion IS NULL AND parte_combinacion IS NULL) OR (grupo_combinacion IS NOT NULL AND parte_combinacion IN (1, 2))',
)
@Check(
  'ck_catalogo_codigos_zona',
  '(zona_x IS NULL AND zona_y IS NULL AND zona_ancho IS NULL AND zona_alto IS NULL) OR (zona_x BETWEEN 0 AND 100 AND zona_y BETWEEN 0 AND 100 AND zona_ancho > 0 AND zona_alto > 0 AND zona_x + zona_ancho <= 100.01 AND zona_y + zona_alto <= 100.01)',
)
@Check('ck_catalogo_codigos_color', "color IS NULL OR color ~ '^#[0-9a-f]{6}$'")
@Check(
  'ck_catalogo_codigos_recorte',
  '(recorte_x IS NULL AND recorte_y IS NULL AND recorte_ancho IS NULL AND recorte_alto IS NULL) OR (recorte_x BETWEEN 0 AND 100 AND recorte_y BETWEEN 0 AND 100 AND recorte_ancho > 0 AND recorte_alto > 0 AND recorte_x + recorte_ancho <= 100.01 AND recorte_y + recorte_alto <= 100.01)',
)
export class CodigoCatalogoOrmEntity {
  /** El id lo genera la aplicación. */
  @PrimaryGeneratedColumn('uuid', { primaryKeyConstraintName: 'pk_catalogo_codigos' })
  id: string;

  @Column({ name: 'id_catalogo', type: 'uuid' })
  idCatalogo: string;

  @Column({ type: 'varchar', length: 20 })
  codigo: string;

  @Column({ type: 'varchar', length: 160 })
  nombre: string;

  @Column({ type: 'numeric', precision: 7, scale: 2, nullable: true })
  precio: string | null;

  @Column({ name: 'precio_normal', type: 'numeric', precision: 7, scale: 2, nullable: true })
  precioNormal: string | null;

  @Column({ type: 'integer' })
  pagina: number;

  /** Advertencias del lector (`SIN_PRECIO`, `CODIGO_REPETIDO`…), para la revisión. */
  @Column({ type: 'text', array: true, default: () => "'{}'" })
  advertencias: string[];

  @Column({ type: 'boolean', default: false })
  corregido: boolean;

  /** D-111: grupo del SET de combinación («p66-1»), o `null`. Migración: AgregarSetCombinacionCodigos. */
  @Column({ name: 'grupo_combinacion', type: 'varchar', length: 20, nullable: true })
  grupoCombinacion: string | null;

  /** D-111: parte 1 o 2 del SET de combinación, o `null`. */
  @Column({ name: 'parte_combinacion', type: 'smallint', nullable: true })
  parteCombinacion: number | null;

  /** D-119: zona del producto en la página, en % (las cuatro juntas o ninguna). Migración: AgregarZonaCodigos. */
  @Column({ name: 'zona_x', type: 'numeric', precision: 5, scale: 2, nullable: true })
  zonaX: string | null;

  @Column({ name: 'zona_y', type: 'numeric', precision: 5, scale: 2, nullable: true })
  zonaY: string | null;

  @Column({ name: 'zona_ancho', type: 'numeric', precision: 5, scale: 2, nullable: true })
  zonaAncho: string | null;

  @Column({ name: 'zona_alto', type: 'numeric', precision: 5, scale: 2, nullable: true })
  zonaAlto: string | null;

  /** D-153: descripción breve del producto. Migración: AgregarDescripcionCodigos. */
  @Column({ type: 'varchar', length: 300, nullable: true })
  descripcion: string | null;

  /** REV2 (D-131): color del tono, #rrggbb en minúsculas. Migración: AgregarColorRecorteCodigos. */
  @Column({ type: 'varchar', length: 7, nullable: true })
  color: string | null;

  /** REV2 (D-130): recuadro de la foto del producto en %, las cuatro juntas o ninguna. */
  @Column({ name: 'recorte_x', type: 'numeric', precision: 5, scale: 2, nullable: true })
  recorteX: string | null;

  @Column({ name: 'recorte_y', type: 'numeric', precision: 5, scale: 2, nullable: true })
  recorteY: string | null;

  @Column({ name: 'recorte_ancho', type: 'numeric', precision: 5, scale: 2, nullable: true })
  recorteAncho: string | null;

  @Column({ name: 'recorte_alto', type: 'numeric', precision: 5, scale: 2, nullable: true })
  recorteAlto: string | null;

  /**
   * D-138: otras páginas donde aparece el código, `[{ pagina, zona, recorte }]` (zona y recorte en %
   * o `null`). Migración: AgregarUbicacionesCodigos.
   */
  @Column({ type: 'jsonb', default: () => "'[]'" })
  ubicaciones: UbicacionCodigoFila[];

  /** D-167: el Vendedor movió el botón «Pedir» a mano. Migración: AgregarBotonFijoCodigos. */
  @Column({ name: 'boton_fijo', type: 'boolean', default: false })
  botonFijo: boolean;

  /** D-172: la foto del tono en la página, en %, o NULL. Migración: AgregarMuestraCodigos. */
  @Column({ type: 'jsonb', nullable: true })
  muestra: { x: number; y: number; ancho: number; alto: number } | null;

  /** D-187: la foto que subió el Vendedor (`<uuid>.webp`), o NULL. Migración: AgregarFotoCodigos. */
  @Column({ type: 'uuid', nullable: true })
  foto: string | null;
}

/** Forma guardada en `ubicaciones` (jsonb). */
export interface UbicacionCodigoFila {
  pagina: number;
  zona: { x: number; y: number; ancho: number; alto: number } | null;
  recorte: { x: number; y: number; ancho: number; alto: number } | null;
  /** D-169: el Vendedor movió el botón en esta página (sin migración: es parte del jsonb). */
  botonFijo?: true;
}
