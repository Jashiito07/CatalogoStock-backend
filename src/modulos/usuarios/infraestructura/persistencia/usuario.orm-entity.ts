import { Check, Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';
import { ROLES, type Rol } from '../../dominio/rol.js';

/**
 * Tabla `usuarios` (RF-USU-02, RNF-02). Migración: CrearTablaUsuarios.
 *
 * Las restricciones repiten en la base las reglas del dominio para que ningún
 * camino (ni un error de programación) guarde datos fuera de las reglas.
 */
@Entity('usuarios')
@Index('uq_usuarios_correo', ['correo'], { unique: true })
@Index('uq_usuarios_google_sub', ['googleSub'], {
  unique: true,
  where: '"google_sub" IS NOT NULL',
})
// D-21 / PA-09: un solo Vendedor, también en la base.
@Index('uq_usuarios_un_vendedor', ['rol'], {
  unique: true,
  where: `rol = 'VENDEDOR'`,
})
@Check('ck_usuarios_correo_minusculas', 'correo = lower(correo)')
// RF-USU-06: una cuenta eliminada queda con un teléfono anonimizado (`+000` y
// 9 dígitos, no es un celular válido) y siempre inactiva.
@Check(
  'ck_usuarios_telefono',
  `telefono ~ '^\\+5939[0-9]{8}$' OR (telefono ~ '^\\+[1-9][0-9]{7,14}$' AND telefono !~ '^\\+593') OR (eliminado_en IS NOT NULL AND telefono ~ '^\\+000[0-9]{9}$')`,
)
@Check(
  'ck_usuarios_eliminado_inactivo',
  'eliminado_en IS NULL OR activo = false',
)
// D-72: la fecha de nacimiento nunca es futura.
@Check(
  'ck_usuarios_fecha_nacimiento_pasada',
  'fecha_nacimiento IS NULL OR fecha_nacimiento <= CURRENT_DATE',
)
@Check(
  'ck_usuarios_privacidad_cliente',
  `rol = 'VENDEDOR' OR (fecha_aceptacion_privacidad IS NOT NULL AND version_privacidad IS NOT NULL)`,
)
export class UsuarioOrmEntity {
  /**
   * El id lo genera la aplicación (GeneradorId) y se inserta tal cual; la
   * columna conserva `DEFAULT gen_random_uuid()` como respaldo.
   */
  @PrimaryGeneratedColumn('uuid', { primaryKeyConstraintName: 'pk_usuarios' })
  id: string;

  @Column({ type: 'varchar', length: 100 })
  nombre: string;

  /** Siempre en minúsculas (ver `ck_usuarios_correo_minusculas`). */
  @Column({ type: 'varchar', length: 254 })
  correo: string;

  /** Celular en E.164: `+5939XXXXXXXX` o de otro país (D-14, D-184). */
  @Column({ type: 'varchar', length: 16 })
  telefono: string;

  /** Hash bcrypt (60 caracteres); nunca la clave (RNF-02). */
  @Column({ name: 'hash_clave', type: 'varchar', length: 100 })
  hashClave: string;

  /** D-183: la persona conoce su clave (la creó o la cambió). `false`: nació con Google y no tiene una. */
  @Column({ name: 'clave_propia', type: 'boolean', default: true })
  clavePropia: boolean;

  @Column({ type: 'enum', enum: ROLES, enumName: 'rol_usuario' })
  rol: Rol;

  @Column({ type: 'boolean', default: true })
  activo: boolean;

  /** `null` solo para el Vendedor semilla. */
  @Column({
    name: 'fecha_aceptacion_privacidad',
    type: 'timestamptz',
    nullable: true,
  })
  fechaAceptacionPrivacidad: Date | null;

  @Column({
    name: 'version_privacidad',
    type: 'varchar',
    length: 50,
    nullable: true,
  })
  versionPrivacidad: string | null;

  /**
   * Cuándo se verificó el correo con un código enviado a él (contrato de
   * correo). `null`: sin verificar (también las cuentas anteriores a esta función).
   */
  @Column({ name: 'correo_verificado_en', type: 'timestamptz', nullable: true })
  correoVerificadoEn: Date | null;

  /**
   * Cuándo se eliminó la cuenta (RF-USU-06, PA-21): sus datos personales se
   * anonimizaron y la fila se conserva para los pedidos, pagos y la bitácora
   * que la referencian. `null`: cuenta vigente.
   */
  @Column({ name: 'eliminado_en', type: 'timestamptz', nullable: true })
  eliminadoEn: Date | null;

  /** D-72: `AAAA-MM-DD`; `null` en cuentas anteriores, en el Vendedor y al eliminar la cuenta. */
  @Column({ name: 'fecha_nacimiento', type: 'date', nullable: true })
  fechaNacimiento: string | null;

  /** D-73: límite para verificar el correo; `null` si ya se verificó o no aplica. */
  @Column({
    name: 'limite_verificacion_correo',
    type: 'timestamptz',
    nullable: true,
  })
  limiteVerificacionCorreo: Date | null;

  /** D-83: cuenta de Google vinculada (`sub` del token); `null` si no hay. Única. */
  @Column({ name: 'google_sub', type: 'varchar', length: 255, nullable: true })
  googleSub: string | null;

  /** D-85: cuándo declaró ser mayor de edad; `null` en cuentas anteriores. */
  @Column({
    name: 'mayoria_edad_declarada_en',
    type: 'timestamptz',
    nullable: true,
  })
  mayoriaEdadDeclaradaEn: Date | null;

  @Column({
    name: 'fecha_creacion',
    type: 'timestamptz',
    default: () => 'now()',
  })
  fechaCreacion: Date;

  @Column({
    name: 'fecha_actualizacion',
    type: 'timestamptz',
    default: () => 'now()',
  })
  fechaActualizacion: Date;
}
