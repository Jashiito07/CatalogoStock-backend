import { Check, Column, Entity, ForeignKey, PrimaryColumn } from 'typeorm';

/**
 * Tabla `existencias` (RF-INV-01, RF-INV-04, D-74, D-77). Migración:
 * CrearTablasInventario.
 *
 * - Una fila por producto; sin fila, el producto está «sin registrar».
 * - `cantidad` de 0 a 99 999.
 * - `fecha_reposicion` solo con `pendiente_reposicion`.
 * - La clave foránea a `productos` se declara por nombre de tabla: el
 *   inventario no importa entidades de otros módulos.
 */
@Entity('existencias')
@ForeignKey('productos', ['idProducto'], ['id'], {
  name: 'fk_existencias_producto',
})
@Check('ck_existencias_cantidad', 'cantidad >= 0 AND cantidad <= 99999')
@Check(
  'ck_existencias_fecha_reposicion',
  'fecha_reposicion IS NULL OR pendiente_reposicion',
)
export class ExistenciaOrmEntity {
  @PrimaryColumn({
    name: 'id_producto',
    type: 'uuid',
    primaryKeyConstraintName: 'pk_existencias',
  })
  idProducto: string;

  @Column({ type: 'integer' })
  cantidad: number;

  @Column({ name: 'pendiente_reposicion', type: 'boolean', default: false })
  pendienteReposicion: boolean;

  /** `date` llega como texto `AAAA-MM-DD`. */
  @Column({ name: 'fecha_reposicion', type: 'date', nullable: true })
  fechaReposicion: string | null;

  @Column({ name: 'actualizado_en', type: 'timestamptz' })
  actualizadoEn: Date;
}
