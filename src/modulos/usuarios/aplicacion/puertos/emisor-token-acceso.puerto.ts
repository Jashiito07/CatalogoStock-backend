import type { Rol } from '../../dominio/rol.js';

/**
 * Identidad que viaja en el token de acceso (`sub`, `rol` y `sid`, contrato de
 * usuarios). `familia` es la familia de rotación de la sesión (D-66): con ella
 * el guard comprueba en cada solicitud que la sesión siga vigente.
 */
export interface IdentidadTokenAcceso {
  idUsuario: string;
  rol: Rol;
  familia: string;
}

/**
 * Lo que se lee de un token con firma válida. `familia` es `null` en los
 * tokens emitidos antes de D-66 (sin `sid`).
 */
export interface IdentidadVerificada {
  idUsuario: string;
  rol: Rol;
  familia: string | null;
}

export interface TokenAccesoEmitido {
  token: string;
  venceEn: Date;
}

/**
 * Puerto del token de acceso (JWT de 15 minutos, D-09).
 * El adaptador usa `@nestjs/jwt` firmado con `JWT_SECRETO`.
 */
export interface EmisorTokenAcceso {
  emitir(
    identidad: IdentidadTokenAcceso,
    ahora: Date,
  ): Promise<TokenAccesoEmitido>;
  /**
   * Comprueba firma y vencimiento. Falla con `TokenAccesoVencidoError`
   * (`TOKEN_VENCIDO`) si venció y con `TokenAccesoAusenteError`
   * (`NO_AUTENTICADO`) si está mal formado o la firma no es válida.
   */
  verificar(token: string): Promise<IdentidadVerificada>;
}

export const EMISOR_TOKEN_ACCESO = Symbol('EMISOR_TOKEN_ACCESO');
