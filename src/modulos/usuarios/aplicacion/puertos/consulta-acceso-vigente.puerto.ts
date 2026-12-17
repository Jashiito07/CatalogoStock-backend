import type { Rol } from '../../dominio/rol.js';

/** Rol actual y estado del correo de una cuenta con sesión vigente (D-66, D-84). */
export interface AccesoVigente {
  rol: Rol;
  /** D-84: `false` si el correo aún no se verificó. */
  correoVerificado: boolean;
}

/**
 * Puerto de la comprobación por solicitud (D-66, reemplaza D-28): con una sola
 * consulta corta dice si la familia de sesión del token sigue vigente (sin
 * revocar y sin vencer) y el usuario sigue activo y sin eliminar.
 */
export interface ConsultaAccesoVigente {
  /**
   * Rol **actual** del usuario y si su correo está verificado, o `null` si la
   * sesión o la cuenta ya no valen.
   */
  accesoVigente(
    familia: string,
    idUsuario: string,
    ahora: Date,
  ): Promise<AccesoVigente | null>;
}

export const CONSULTA_ACCESO_VIGENTE = Symbol('CONSULTA_ACCESO_VIGENTE');
