import type { Reloj } from '../../../../compartido/aplicacion/reloj.puerto.js';
import {
  SesionTerminadaError,
  TokenAccesoVencidoError,
} from '../../dominio/errores-autenticacion.js';
import type { ActorAutenticado } from '../../dominio/propiedad.js';
import type { ConsultaAccesoVigente } from '../puertos/consulta-acceso-vigente.puerto.js';
import type { EmisorTokenAcceso } from '../puertos/emisor-token-acceso.puerto.js';

/**
 * Comprueba el token de acceso de cada solicitud protegida (RF-USU-03, D-66).
 *
 * 1. Firma y vencimiento del JWT (401 `NO_AUTENTICADO` / `TOKEN_VENCIDO`).
 * 2. Un token sin `sid` (emitido antes de D-66) se trata como vencido: la app
 *    y el panel lo renuevan solos y reciben uno con `sid`.
 * 3. La familia de sesión debe seguir vigente y el usuario activo y sin
 *    eliminar; si no, 401 `NO_AUTENTICADO` (la app y el panel llevan al ingreso).
 *    Así cerrar sesión, desactivar o eliminar la cuenta cortan el acceso al instante.
 * 4. El rol se toma de la base, no del token.
 * 5. D-84: también devuelve si el correo está verificado; el guard decide si
 *    la ruta lo exige.
 */
/** Actor de la solicitud más el estado de su correo (D-84). */
export interface AccesoComprobado extends ActorAutenticado {
  correoVerificado: boolean;
}

export class ComprobarAccesoCasoUso {
  constructor(
    private readonly emisor: EmisorTokenAcceso,
    private readonly consulta: ConsultaAccesoVigente,
    private readonly reloj: Reloj,
  ) {}

  async ejecutar(token: string): Promise<AccesoComprobado> {
    const identidad = await this.emisor.verificar(token);
    if (identidad.familia === null) {
      throw new TokenAccesoVencidoError();
    }
    const acceso = await this.consulta.accesoVigente(
      identidad.familia,
      identidad.idUsuario,
      this.reloj.ahora(),
    );
    if (acceso === null) {
      throw new SesionTerminadaError();
    }
    return {
      id: identidad.idUsuario,
      rol: acceso.rol,
      correoVerificado: acceso.correoVerificado,
    };
  }
}
