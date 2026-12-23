import type { MotivoRevocacion, Sesion } from '../../dominio/sesion.js';

/** Puerto de persistencia de sesiones (tabla `sesiones`, D-09). */
export interface SesionRepositorio {
  crear(sesion: Sesion): Promise<void>;
  /** Busca por el hash del token de renovación (nunca por el token). */
  buscarPorHashToken(hashToken: string): Promise<Sesion | null>;
  /**
   * D-202: la sesión que reemplazó a `rotada` (misma familia, creada en el instante en que
   * `rotada` se revocó), esté vigente o no.
   */
  buscarReemplazo(rotada: Sesion): Promise<Sesion | null>;
  /**
   * Guarda una rotación de forma **atómica**: marca `anterior` como rotada solo
   * si seguía sin revocar y, en la misma transacción, inserta `siguiente`.
   * Devuelve `false` (sin insertar nada) si otra solicitud ya la había revocado:
   * es una reutilización concurrente del mismo token.
   */
  guardarRotacion(anterior: Sesion, siguiente: Sesion): Promise<boolean>;
  /** Revoca todas las sesiones aún vigentes de la familia. Devuelve cuántas revocó. */
  revocarFamilia(
    familia: string,
    motivo: Exclude<MotivoRevocacion, 'ROTADA'>,
    ahora: Date,
  ): Promise<number>;
  /**
   * Revoca como `CERRADA` todas las sesiones aún vigentes del usuario (todas
   * sus familias), salvo las de `familiaConservada` si se indica (RF-USU-05:
   * el cambio de clave conserva la sesión actual). Devuelve cuántas revocó.
   */
  revocarDeUsuario(
    idUsuario: string,
    ahora: Date,
    familiaConservada?: string,
  ): Promise<number>;
  /**
   * D-68: borra las sesiones revocadas o vencidas antes de `antesDe` (las
   * vigentes nunca). Fuera de transacción. Devuelve cuántas borró.
   */
  eliminarAntiguas(antesDe: Date): Promise<number>;
}

export const SESION_REPOSITORIO = Symbol('SESION_REPOSITORIO');
