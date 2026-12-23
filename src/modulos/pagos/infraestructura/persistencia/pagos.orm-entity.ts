import { Check, Column, Entity, ForeignKey, Index, PrimaryColumn, Unique } from 'typeorm';

/** Tabla `cuentas_bancarias` (D-120, contrato pagos.md). Migración CrearTablasPagos. */
@Entity('cuentas_bancarias')
@ForeignKey('usuarios', ['idVendedor'], ['id'], { name: 'fk_cuentas_bancarias_vendedor', onDelete: 'CASCADE' })
@Unique('uq_cuentas_bancarias_orden', ['idVendedor', 'orden'])
@Check('ck_cuentas_bancarias_tipo', "tipo IN ('AHORROS', 'CORRIENTE')")
@Check('ck_cuentas_bancarias_orden', 'orden BETWEEN 0 AND 2')
export class CuentaBancariaOrmEntity {
  @PrimaryColumn({ type: 'uuid', primaryKeyConstraintName: 'pk_cuentas_bancarias' })
  id: string;

  @Column({ name: 'id_vendedor', type: 'uuid' })
  idVendedor: string;

  @Column({ type: 'smallint' })
  orden: number;

  @Column({ type: 'varchar', length: 60 })
  banco: string;

  @Column({ type: 'varchar', length: 10 })
  tipo: string;

  @Column({ type: 'varchar', length: 20 })
  numero: string;

  @Column({ type: 'varchar', length: 80 })
  titular: string;

  @Column({ type: 'varchar', length: 13 })
  identificacion: string;
}

/**
 * Tabla `pagos` (D-121): un registro por intento (PA-05). El comprobante vive en la carpeta
 * privada del servidor; aquí solo su nombre `<uuid>.<ext>`, su tipo y su tamaño (PA-13).
 */
@Entity('pagos')
@ForeignKey('pedidos', ['idPedido'], ['id'], { name: 'fk_pagos_pedido' })
@ForeignKey('usuarios', ['idCliente'], ['id'], { name: 'fk_pagos_cliente' })
@ForeignKey('usuarios', ['idVendedor'], ['id'], { name: 'fk_pagos_vendedor' })
@ForeignKey('usuarios', ['revisadoPor'], ['id'], { name: 'fk_pagos_revisado_por' })
@ForeignKey('usuarios', ['devolucionPor'], ['id'], { name: 'fk_pagos_devolucion_por' })
@Unique('uq_pagos_id_cambio', ['idCambio'])
@ForeignKey('usuarios', ['cobradoPor'], ['id'], { name: 'fk_pagos_cobrado_por' })
@Index('ix_pagos_pedido', ['idPedido', 'creadoEn'])
@Index('ix_pagos_huella', ['idVendedor', 'huellaComprobante'])
@Check('ck_pagos_metodo', "metodo IN ('TRANSFERENCIA', 'EFECTIVO', 'MIXTO')")
@Check(
  'ck_pagos_monto_efectivo',
  "(metodo = 'MIXTO') = (monto_efectivo IS NOT NULL) AND (monto_efectivo IS NULL OR monto_efectivo > 0)",
)
@Check('ck_pagos_estado', "estado IN ('EN_REVISION', 'CONFIRMADO', 'RECHAZADO')")
@Check('ck_pagos_monto', 'monto > 0')
@Check('ck_pagos_tipo_comprobante', "tipo_comprobante IN ('image/jpeg', 'image/png', 'application/pdf')")
@Check(
  'ck_pagos_revision',
  "(estado = 'EN_REVISION') = (revisado_en IS NULL) AND (estado = 'RECHAZADO') = (motivo_rechazo IS NOT NULL)",
)
@Check(
  'ck_pagos_devolucion',
  "(devolucion IS NULL OR devolucion IN ('PENDIENTE', 'DEVUELTO', 'SIN_DINERO')) AND (devolucion IN ('DEVUELTO', 'SIN_DINERO')) IS TRUE = (devolucion_en IS NOT NULL)",
)
@Check(
  'ck_pagos_comprobante',
  "(metodo <> 'EFECTIVO') = (archivo_comprobante IS NOT NULL) AND (archivo_comprobante IS NULL) = (tipo_comprobante IS NULL) AND (archivo_comprobante IS NULL) = (tamanio_comprobante IS NULL)",
)
@Check('ck_pagos_lectura', "lectura IS NULL OR lectura IN ('PARECE', 'NO_PARECE', 'SIN_LEER')")
@Check(
  'ck_pagos_cobro',
  "(cobrado_en IS NULL) = (cobrado_por IS NULL) AND (cobrado_en IS NULL OR (metodo <> 'TRANSFERENCIA' AND estado = 'CONFIRMADO'))",
)
export class PagoOrmEntity {
  @PrimaryColumn({ type: 'uuid', primaryKeyConstraintName: 'pk_pagos' })
  id: string;

  @Column({ name: 'id_pedido', type: 'uuid' })
  idPedido: string;

  @Column({ name: 'id_cliente', type: 'uuid' })
  idCliente: string;

  @Column({ name: 'id_vendedor', type: 'uuid' })
  idVendedor: string;

  @Column({ name: 'id_cambio', type: 'uuid' })
  idCambio: string;

  @Column({ type: 'varchar', length: 20 })
  metodo: string;

  @Column({ type: 'varchar', length: 15 })
  estado: string;

  @Column({ type: 'numeric', precision: 7, scale: 2 })
  monto: string;

  /** D-196: el resto en efectivo; solo en MIXTO. Migración AgregarEntregaYPagoMixto. */
  @Column({ name: 'monto_efectivo', type: 'numeric', precision: 9, scale: 2, nullable: true })
  montoEfectivo: string | null;

  @Column({ name: 'total_pedido', type: 'numeric', precision: 9, scale: 2 })
  totalPedido: string;

  @Column({ type: 'date' })
  fecha: string;

  /** D-193: opcional. Migración AgregarPagoEfectivo. */
  @Column({ type: 'varchar', length: 40, nullable: true })
  referencia: string | null;

  @Column({ name: 'archivo_comprobante', type: 'varchar', length: 45, nullable: true })
  archivoComprobante: string | null;

  @Column({ name: 'tipo_comprobante', type: 'varchar', length: 20, nullable: true })
  tipoComprobante: string | null;

  @Column({ name: 'tamanio_comprobante', type: 'integer', nullable: true })
  tamanioComprobante: number | null;

  @Column({ name: 'motivo_rechazo', type: 'varchar', length: 300, nullable: true })
  motivoRechazo: string | null;

  @Column({ name: 'creado_en', type: 'timestamptz' })
  creadoEn: Date;

  @Column({ name: 'revisado_por', type: 'uuid', nullable: true })
  revisadoPor: string | null;

  @Column({ name: 'revisado_en', type: 'timestamptz', nullable: true })
  revisadoEn: Date | null;

  /** D-189: migración AgregarDevolucionPagos. */
  @Column({ type: 'varchar', length: 10, nullable: true })
  devolucion: string | null;

  @Column({ name: 'devolucion_por', type: 'uuid', nullable: true })
  devolucionPor: string | null;

  @Column({ name: 'devolucion_en', type: 'timestamptz', nullable: true })
  devolucionEn: Date | null;

  /** D-191: migración AgregarPagoEfectivo. */
  @Column({ name: 'cobrado_por', type: 'uuid', nullable: true })
  cobradoPor: string | null;

  @Column({ name: 'cobrado_en', type: 'timestamptz', nullable: true })
  cobradoEn: Date | null;

  /** D-194: SHA-256 del archivo, para reconocer una imagen repetida. */
  @Column({ name: 'huella_comprobante', type: 'varchar', length: 64, nullable: true })
  huellaComprobante: string | null;

  @Column({ type: 'varchar', length: 10, nullable: true })
  lectura: string | null;

  /** D-194: número del otro pedido con la misma imagen. */
  @Column({ name: 'repetido_en', type: 'integer', nullable: true })
  repetidoEn: number | null;
}
