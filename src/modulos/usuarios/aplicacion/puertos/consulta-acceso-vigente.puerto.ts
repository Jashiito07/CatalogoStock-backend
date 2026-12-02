import type { Rol } from '../../dominio/rol.js';

/**
 * Puerto de la comprobación por solicitud (D-66, reemplaza D-28): con una sola
 * consulta corta dice si la familia de sesión del token sigue vigente (sin
 * revocar y sin vencer) y el usuario sigue activo y sin eliminar.
 */
export interface ConsultaAccesoVigente {
  /** Rol **actual** del usuario, o `null` si la sesión o la cuenta ya no valen. */
  rolVigente(
    familia: string,
    idUsuario: string,
    ahora: Date,
  ): Promise<Rol | null>;
}

export const CONSULTA_ACCESO_VIGENTE = Symbol('CONSULTA_ACCESO_VIGENTE');
