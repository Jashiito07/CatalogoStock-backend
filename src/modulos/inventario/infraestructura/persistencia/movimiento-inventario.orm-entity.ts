import {
  Check,
  Column,
  Entity,
  ForeignKey,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';
import type { MotivoMovimiento } from '../../dominio/existencia.js';

/**
 * Tabla `movimientos_inventario` (RF-INV-05, CA-08, D-76, D-77). Migración:
 * CrearTablasInventario. Nunca se edita ni se borra una fila.
 *
 * - `cantidad_anterior` es nula en el primer registro del stock.
 * - `motivo` de la lista fija de D-76 o de un pedido (D-118); `nota` obligatoria con `OTRO`.
 * - Claves foráneas a `productos` y `usuarios` por nombre de tabla.
 */
@Entity('movimientos_inventario')
@ForeignKey('productos', ['idProducto'], ['id'], {
  name: 'fk_movimientos_inventario_producto',
})
@ForeignKey('usuarios', ['idUsuario'], ['id'], {
  name: 'fk_movimientos_inventario_usuario',
})
@Index('ix_movimientos_inventario_producto_fecha', ['idProducto', 'creadoEn'])
@Check(
  'ck_movimientos_inventario_cantidades',
  'cantidad_nueva >= 0 AND (cantidad_anterior IS NULL OR cantidad_anterior >= 0)',
)
@Check(
  'ck_movimientos_inventario_motivo',
  `motivo IN ('REPOSICION', 'CORRECCION_CONTEO', 'DANADO_VENCIDO', 'OTRO', 'RESERVA_PEDIDO', 'LIBERACION_PEDIDO')`,
)
@Check('ck_movimientos_inventario_nota', `motivo <> 'OTRO' OR nota IS NOT NULL`)
export class MovimientoInventarioOrmEntity {
  /** El id lo genera la aplicación. */
  @PrimaryGeneratedColumn('uuid', {
    primaryKeyConstraintName: 'pk_movimientos_inventario',
  })
  id: string;

  @Column({ name: 'id_producto', type: 'uuid' })
  idProducto: string;

  @Column({ name: 'cantidad_anterior', type: 'integer', nullable: true })
  cantidadAnterior: number | null;

  @Column({ name: 'cantidad_nueva', type: 'integer' })
  cantidadNueva: number;

  @Column({ type: 'varchar', length: 20 })
  motivo: MotivoMovimiento;

  @Column({ type: 'varchar', length: 200, nullable: true })
  nota: string | null;

  @Column({ name: 'id_usuario', type: 'uuid' })
  idUsuario: string;

  @Column({ name: 'creado_en', type: 'timestamptz', default: () => 'now()' })
  creadoEn: Date;
}
