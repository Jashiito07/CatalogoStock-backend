/** Datos que entrega un ID token de Google ya verificado (D-83). */
export interface IdentidadGoogle {
  /** Identificador fijo de la cuenta de Google (`sub`). */
  sub: string;
  correo: string;
  /** `email_verified` del token: Google comprobó que el correo es de la persona. */
  correoVerificado: boolean;
  /** Nombre que muestra Google; puede faltar. */
  nombre: string | null;
}

/**
 * Puerto que verifica un ID token de Google (D-83): firma, vencimiento,
 * emisor y que el `aud` sea el ID de cliente web de la app. Lanza
 * `TokenGoogleInvalidoError` si no vale y `GoogleNoConfiguradoError` si el
 * servidor no tiene el ID de cliente configurado.
 */
export interface VerificadorGoogle {
  verificar(idToken: string): Promise<IdentidadGoogle>;
}

export const VERIFICADOR_GOOGLE = Symbol('VERIFICADOR_GOOGLE');
