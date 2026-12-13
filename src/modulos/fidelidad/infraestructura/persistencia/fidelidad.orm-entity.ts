import { Check, Column, Entity, Index, PrimaryColumn, Unique } from 'typeorm';

/** Migración CrearProgramaFidelidad (D-126). Sin fila, el programa está encendido (D-129). */
@Entity('fidelidad_programas')
export class ProgramaFidelidadOrmEntity {
  @PrimaryColumn({ name: 'id_vendedor', type: 'uuid', primaryKeyConstraintName: 'pk_fidelidad_programas' })
  idVendedor: string;

  @Column({ type: 'boolean', default: true })
  activo: boolean;

  @Column({ name: 'actualizado_en', type: 'timestamptz' })
  actualizadoEn: Date;
}

@Entity('fidelidad_premios')
@Index('uq_fidelidad_premios_pendiente', ['idCliente', 'idVendedor'], { unique: true, where: "estado <> 'USADO'" })
@Index('ix_fidelidad_premios_pedido', ['idPedido'])
@Check('ck_fidelidad_premios_estado', "estado IN ('DISPONIBLE', 'RESERVADO', 'USADO')")
@Check('ck_fidelidad_premios_pedido', "(estado = 'DISPONIBLE') = (id_pedido IS NULL)")
export class PremioFidelidadOrmEntity {
  @PrimaryColumn({ type: 'uuid', primaryKeyConstraintName: 'pk_fidelidad_premios' })
  id: string;

  @Column({ name: 'id_cliente', type: 'uuid' })
  idCliente: string;

  @Column({ name: 'id_vendedor', type: 'uuid' })
  idVendedor: string;

  @Column({ type: 'varchar', length: 12 })
  estado: string;

  @Column({ name: 'id_pedido', type: 'uuid', nullable: true })
  idPedido: string | null;

  @Column({ name: 'creado_en', type: 'timestamptz' })
  creadoEn: Date;

  @Column({ name: 'actualizado_en', type: 'timestamptz' })
  actualizadoEn: Date;
}

@Entity('fidelidad_fichas')
@Unique('uq_fidelidad_fichas_pedido', ['idPedido'])
@Index('ix_fidelidad_fichas_libres', ['idCliente', 'idVendedor', 'creadoEn'], { where: 'id_premio IS NULL' })
export class FichaFidelidadOrmEntity {
  @PrimaryColumn({ type: 'uuid', primaryKeyConstraintName: 'pk_fidelidad_fichas' })
  id: string;

  @Column({ name: 'id_cliente', type: 'uuid' })
  idCliente: string;

  @Column({ name: 'id_vendedor', type: 'uuid' })
  idVendedor: string;

  @Column({ name: 'id_pedido', type: 'uuid' })
  idPedido: string;

  @Column({ name: 'id_premio', type: 'uuid', nullable: true })
  idPremio: string | null;

  @Column({ name: 'creado_en', type: 'timestamptz' })
  creadoEn: Date;
}
