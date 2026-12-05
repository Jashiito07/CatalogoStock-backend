import { OAuth2Client } from 'google-auth-library';
import type {
  IdentidadGoogle,
  VerificadorGoogle,
} from '../../aplicacion/puertos/verificador-google.puerto.js';
import {
  GoogleNoConfiguradoError,
  TokenGoogleInvalidoError,
} from '../../dominio/errores-google.js';

/** Emisores válidos de un ID token de Google. */
const EMISORES_GOOGLE = new Set([
  'accounts.google.com',
  'https://accounts.google.com',
]);

/**
 * Adaptador de VerificadorGoogle con la librería oficial `google-auth-library`
 * (D-83). `verifyIdToken` comprueba la firma con las claves públicas de Google
 * (las descarga y las guarda en caché), el vencimiento y que `aud` sea el ID de
 * cliente web. El emisor se comprueba aquí. Nunca se registra el token.
 */
export class VerificadorGoogleOauth implements VerificadorGoogle {
  private readonly cliente = new OAuth2Client();

  constructor(private readonly idClienteWeb: string | undefined) {}

  async verificar(idToken: string): Promise<IdentidadGoogle> {
    if (!this.idClienteWeb) {
      throw new GoogleNoConfiguradoError();
    }
    let carga;
    try {
      const ticket = await this.cliente.verifyIdToken({
        idToken,
        audience: this.idClienteWeb,
      });
      carga = ticket.getPayload();
    } catch {
      throw new TokenGoogleInvalidoError();
    }
    if (
      carga === undefined ||
      !EMISORES_GOOGLE.has(carga.iss) ||
      typeof carga.sub !== 'string' ||
      carga.sub.length === 0 ||
      typeof carga.email !== 'string'
    ) {
      throw new TokenGoogleInvalidoError();
    }
    return {
      sub: carga.sub,
      correo: carga.email,
      correoVerificado: carga.email_verified === true,
      nombre:
        typeof carga.name === 'string' && carga.name.trim() !== ''
          ? carga.name
          : null,
    };
  }
}
