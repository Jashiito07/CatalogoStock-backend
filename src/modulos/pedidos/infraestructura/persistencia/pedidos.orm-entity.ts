import { Check, Column, Entity, ForeignKey, Index, PrimaryColumn, Unique } from 'typeorm';

const ESTADOS =
  "'PENDIENTE_SINCRONIZACION', 'RECIBIDO', 'PENDIENTE_PAGO', 'PAGO_EN_REVISION', 'PAGO_CONFIRMADO', " +
  "'PAGO_RECHAZADO', 'CONFIRMADO', 'PREPARADO', 'ENTREGADO', 'CANCELADO'";

/**
 * Tabla `pedidos` (F6, contrato pedidos.md). Migración CrearTablasPedidos. El número sale de la
 * secuencia `pedidos_numero_seq`.
 */
@Entity('pedidos')
@ForeignKey('usuarios', ['idCliente'], ['id'], { name: 'fk_pedidos_cliente' })
@ForeignKey('usuarios', ['idVendedor'], ['id'], { name: 'fk_pedidos_vendedor' })
@Unique('uq_pedidos_numero', ['numero'])
@Index('ix_pedidos_cliente', ['idCliente', 'creadoEn'])
@Index('ix_pedidos_vendedor', ['idVendedor', 'creadoEn'])
@Index('ix_pedidos_entregados', ['idVendedor', 'entregadoEn'])
@Check('ck_pedidos_entregado_en', "entregado_en IS NULL OR estado = 'ENTREGADO'")
@Check('ck_pedidos_estado', `estado IN (${ESTADOS})`)
@Check(
  'ck_pedidos_cancelacion',
  "(estado = 'CANCELADO') = (cancelado_por IS NOT NULL AND cancelado_en IS NOT NULL)",
)
@Check(
  'ck_pedidos_destinatario',
  "num_nonnulls(destinatario_nombre, destinatario_telefono, destinatario_ciudad) IN (0, 3) AND (destinatario_telefono IS NULL OR destinatario_telefono ~ '^\\+5939[0-9]{8}$')",
)
@Check('ck_pedidos_entrega', "entrega IS NULL OR entrega IN ('RETIRO', 'DELIVERY', 'ENCOMIENDA')")
@Check(
  'ck_pedidos_costo_envio',
  "costo_envio >= 0 AND (costo_envio = 0 OR entrega IS NOT DISTINCT FROM 'DELIVERY') AND (costo_encomienda IS NULL OR (costo_encomienda > 0 AND entrega IS NOT DISTINCT FROM 'ENCOMIENDA'))",
)
@Check('ck_pedidos_cancelado_por', "cancelado_por IS NULL OR cancelado_por IN ('CLIENTE', 'VENDEDOR')")
@Check(
  'ck_pedidos_descuento_fidelidad',
  'descuento_fidelidad >= 0 AND (id_premio_fidelidad IS NOT NULL OR descuento_fidelidad = 0)',
)
export class PedidoOrmEntity {
  @PrimaryColumn({ type: 'uuid', primaryKeyConstraintName: 'pk_pedidos' })
  id: string;

  @Column({ type: 'integer' })
  numero: number;

  @Column({ name: 'id_cliente', type: 'uuid' })
  idCliente: string;

  @Column({ name: 'id_vendedor', type: 'uuid' })
  idVendedor: string;

  @Column({ type: 'varchar', length: 30 })
  estado: string;

  @Column({ name: 'en_revision', type: 'boolean', default: false })
  enRevision: boolean;

  @Column({ type: 'varchar', length: 300, nullable: true })
  nota: string | null;

  /** D-184: quién recibe, si es para otra persona (los tres datos o ninguno). */
  @Column({ name: 'destinatario_nombre', type: 'varchar', length: 100, nullable: true })
  destinatarioNombre: string | null;

  @Column({ name: 'destinatario_telefono', type: 'varchar', length: 13, nullable: true })
  destinatarioTelefono: string | null;

  @Column({ name: 'destinatario_ciudad', type: 'varchar', length: 80, nullable: true })
  destinatarioCiudad: string | null;

  /** D-195: cómo lo recibe; `null` en los pedidos anteriores. Migración AgregarEntregaYPagoMixto. */
  @Column({ type: 'varchar', length: 10, nullable: true })
  entrega: string | null;

  @Column({ name: 'entrega_direccion', type: 'varchar', length: 200, nullable: true })
  entregaDireccion: string | null;

  @Column({ name: 'entrega_por_whatsapp', type: 'boolean', default: false })
  entregaPorWhatsapp: boolean;

  @Column({ name: 'entrega_destino', type: 'varchar', length: 80, nullable: true })
  entregaDestino: string | null;

  @Column({ name: 'entrega_transporte', type: 'varchar', length: 80, nullable: true })
  entregaTransporte: string | null;

  @Column({ name: 'costo_envio', type: 'numeric', precision: 7, scale: 2, default: '0' })
  costoEnvio: string;

  /** D-197: informativo; no entra en el total. */
  @Column({ name: 'costo_encomienda', type: 'numeric', precision: 7, scale: 2, nullable: true })
  costoEncomienda: string | null;

  @Column({ name: 'nota_revision', type: 'varchar', length: 300, nullable: true })
  notaRevision: string | null;

  @Column({ name: 'creado_en_dispositivo', type: 'timestamptz' })
  creadoEnDispositivo: Date;

  @Column({ name: 'creado_en', type: 'timestamptz' })
  creadoEn: Date;

  @Column({ name: 'actualizado_en', type: 'timestamptz' })
  actualizadoEn: Date;

  @Column({ name: 'cancelado_por', type: 'varchar', length: 10, nullable: true })
  canceladoPor: string | null;

  @Column({ name: 'motivo_cancelacion', type: 'varchar', length: 300, nullable: true })
  motivoCancelacion: string | null;

  @Column({ name: 'cancelado_en', type: 'timestamptz', nullable: true })
  canceladoEn: Date | null;

  /** D-200: cuándo pasó a Entregado. Migración AgregarFechaEntregaYMarcaLinea. */
  @Column({ name: 'entregado_en', type: 'timestamptz', nullable: true })
  entregadoEn: Date | null;

  /** FID (D-126): premio de fidelidad que usa el pedido. Migración: CrearProgramaFidelidad. */
  @Column({ name: 'id_premio_fidelidad', type: 'uuid', nullable: true })
  idPremioFidelidad: string | null;

  /** FID (D-100): descuento calculado por el servidor, guardado para consultas e historial. */
  @Column({ name: 'descuento_fidelidad', type: 'numeric', precision: 9, scale: 2, default: '0' })
  descuentoFidelidad: string;
}

/** Tabla `lineas_pedido`: copia del nombre y del precio del servidor al recibir (PA-07). */
@Entity('lineas_pedido')
@ForeignKey('pedidos', ['idPedido'], ['id'], { name: 'fk_lineas_pedido_pedido', onDelete: 'CASCADE' })
@ForeignKey('marcas', ['idMarca'], ['id'], { name: 'fk_lineas_pedido_marca' })
@Index('ix_lineas_pedido_pedido', ['idPedido', 'posicion'])
@Check(
  'ck_lineas_pedido_tipo',
  "(tipo = 'INMEDIATA' AND id_producto IS NOT NULL AND id_catalogo IS NULL AND codigos IS NULL) OR (tipo = 'ENCARGO' AND id_producto IS NULL AND id_catalogo IS NOT NULL AND codigos IS NOT NULL AND cantidad_reservada = 0)",
)
@Check(
  'ck_lineas_pedido_cantidad',
  'cantidad BETWEEN 1 AND 99 AND cantidad_reservada BETWEEN 0 AND cantidad',
)
@Check('ck_lineas_pedido_senal', "senal IS NULL OR senal IN ('SIN_STOCK', 'CODIGO_NO_VIGENTE')")
@Check('ck_lineas_pedido_precio', 'precio_unitario IS NULL OR precio_unitario > 0')
@Check('ck_lineas_pedido_promocion', 'porcentaje_promocion BETWEEN 0 AND 100')
export class LineaPedidoOrmEntity {
  @PrimaryColumn({ type: 'uuid', primaryKeyConstraintName: 'pk_lineas_pedido' })
  id: string;

  @Column({ name: 'id_pedido', type: 'uuid' })
  idPedido: string;

  @Column({ type: 'smallint' })
  posicion: number;

  @Column({ type: 'varchar', length: 10 })
  tipo: string;

  @Column({ name: 'id_producto', type: 'uuid', nullable: true })
  idProducto: string | null;

  @Column({ name: 'id_catalogo', type: 'uuid', nullable: true })
  idCatalogo: string | null;

  /** D-200: copia, porque el catálogo se puede eliminar. */
  @Column({ name: 'id_marca', type: 'uuid', nullable: true })
  idMarca: string | null;

  /** «4683» o «4683+5104» (SET de combinación, D-111). */
  @Column({ type: 'varchar', length: 41, nullable: true })
  codigos: string | null;

  @Column({ type: 'varchar', length: 200 })
  nombre: string;

  /** D-182: copia de lo que la revista da gratis con el producto. */
  @Column({ type: 'varchar', length: 200, nullable: true })
  regalo: string | null;

  @Column({ name: 'precio_unitario', type: 'numeric', precision: 9, scale: 2, nullable: true })
  precioUnitario: string | null;

  @Column({ type: 'smallint' })
  cantidad: number;

  @Column({ name: 'cantidad_reservada', type: 'smallint', default: 0 })
  cantidadReservada: number;

  /** D-137: porcentaje de la promoción por productos iguales (0 en pedidos anteriores). */
  @Column({ name: 'porcentaje_promocion', type: 'smallint', default: 0 })
  porcentajePromocion: number;

  /** D-173: `true` en pedidos anteriores (una de cada par). Migración: AgregarReglaPromocionLineas. */
  @Column({ name: 'promocion_por_pares', type: 'boolean', default: true })
  promocionPorPares: boolean;

  @Column({ type: 'varchar', length: 20, nullable: true })
  senal: string | null;

  @Column({ name: 'precio_anterior', type: 'numeric', precision: 9, scale: 2, nullable: true })
  precioAnterior: string | null;
}

/** Tabla `conflictos_sincronizacion` (RN-12, RF-SIN-06). */
@Entity('conflictos_sincronizacion')
@ForeignKey('pedidos', ['idPedido'], ['id'], {
  name: 'fk_conflictos_sincronizacion_pedido',
  onDelete: 'CASCADE',
})
@Index('ix_conflictos_sincronizacion_pedido', ['idPedido'])
@Check('ck_conflictos_sincronizacion_tipo', "tipo IN ('STOCK', 'PRECIO', 'CODIGO')")
export class ConflictoOrmEntity {
  @PrimaryColumn({ type: 'uuid', primaryKeyConstraintName: 'pk_conflictos_sincronizacion' })
  id: string;

  @Column({ name: 'id_pedido', type: 'uuid' })
  idPedido: string;

  @Column({ type: 'varchar', length: 10 })
  tipo: string;

  @Column({ type: 'jsonb', default: () => "'{}'" })
  detalle: Record<string, unknown>;

  @Column({ name: 'creado_en', type: 'timestamptz' })
  creadoEn: Date;

  @Column({ name: 'resuelto_en', type: 'timestamptz', nullable: true })
  resueltoEn: Date | null;
}

/** Tabla `cambios_procesados`: un UUID de cambio del celular se procesa una sola vez (RNF-07). */
@Entity('cambios_procesados')
@ForeignKey('usuarios', ['idUsuario'], ['id'], { name: 'fk_cambios_procesados_usuario' })
@ForeignKey('pedidos', ['idPedido'], ['id'], { name: 'fk_cambios_procesados_pedido', onDelete: 'CASCADE' })
@Check('ck_cambios_procesados_tipo', "tipo IN ('CREAR_PEDIDO', 'MODIFICAR_PEDIDO', 'CANCELAR_PEDIDO')")
export class CambioProcesadoOrmEntity {
  @PrimaryColumn({ type: 'uuid', primaryKeyConstraintName: 'pk_cambios_procesados' })
  id: string;

  @Column({ name: 'id_usuario', type: 'uuid' })
  idUsuario: string;

  @Column({ type: 'varchar', length: 20 })
  tipo: string;

  @Column({ name: 'id_pedido', type: 'uuid' })
  idPedido: string;

  @Column({ name: 'creado_en', type: 'timestamptz' })
  creadoEn: Date;
}
