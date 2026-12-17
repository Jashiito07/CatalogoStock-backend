import { randomBytes } from 'node:crypto';
import { Logger } from '@nestjs/common';
import { OAuth2Client } from 'google-auth-library';
import type {
  EnviadorCorreo,
  MensajeCorreo,
} from '../../aplicacion/puertos/enviador-correo.puerto.js';
import { CorreoNoDisponibleError } from '../../dominio/errores-correo.js';

/** Configuración de la API de Gmail (variables `GMAIL_*` y `CORREO_REMITENTE`). */
export interface OpcionesGmailApi {
  clienteId: string;
  clienteSecreto: string;
  /** Token de renovación de la cuenta remitente (permiso `gmail.send`). Secreto. */
  tokenRenovacion: string;
  /** Remitente visible: «CatálogoStock <correo@ejemplo.com>». */
  remitente: string;
}

/** Lo único que se usa del cliente OAuth de Google; permite sustituirlo en las pruebas. */
export interface ClienteHttpGmail {
  request(opciones: {
    url: string;
    method: 'POST';
    data: { raw: string };
    timeout: number;
  }): Promise<unknown>;
}

export const URL_ENVIO_GMAIL =
  'https://gmail.googleapis.com/gmail/v1/users/me/messages/send';
/** Único permiso que se pide: enviar correos (no leerlos). */
export const PERMISO_ENVIO_GMAIL = 'https://www.googleapis.com/auth/gmail.send';
const ESPERA_ENVIO_MS = 15_000;

/** Encabezado con tildes en UTF-8 (RFC 2047), por ejemplo el asunto o «CatálogoStock». */
function codificarEncabezado(valor: string): string {
  return /^[\x20-\x7e]*$/.test(valor)
    ? valor
    : `=?UTF-8?B?${Buffer.from(valor, 'utf8').toString('base64')}?=`;
}

/** «Nombre <correo>» con el nombre codificado si lleva tildes. */
function codificarRemitente(remitente: string): string {
  const partes = /^(.*?)\s*<([^<>\s]+)>$/.exec(remitente.trim());
  if (partes === null) {
    return remitente.trim();
  }
  const [, nombre, correo] = partes;
  return nombre === ''
    ? `<${correo}>`
    : `${codificarEncabezado(nombre)} <${correo}>`;
}

/** Base64 en líneas de 76 caracteres (como exige MIME). */
function base64EnLineas(texto: string): string {
  const base64 = Buffer.from(texto, 'utf8').toString('base64');
  return base64.replace(/.{1,76}/g, (linea) => `${linea}\r\n`).trimEnd();
}

/** Arma el mensaje MIME (texto + HTML) que se envía en el campo `raw`. Público para las pruebas. */
export function armarMensajeMime(
  remitente: string,
  mensaje: MensajeCorreo,
  frontera = `cs-${randomBytes(12).toString('hex')}`,
): string {
  if (/[\r\n]/.test(mensaje.para) || /[\r\n]/.test(mensaje.asunto)) {
    // Sin saltos de línea en los encabezados (inyección de encabezados).
    throw new Error('Encabezado de correo no válido.');
  }
  return [
    `From: ${codificarRemitente(remitente)}`,
    `To: ${mensaje.para}`,
    `Subject: ${codificarEncabezado(mensaje.asunto)}`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/alternative; boundary="${frontera}"`,
    '',
    `--${frontera}`,
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
    '',
    base64EnLineas(mensaje.texto),
    `--${frontera}`,
    'Content-Type: text/html; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
    '',
    base64EnLineas(mensaje.html),
    `--${frontera}--`,
    '',
  ].join('\r\n');
}

/** Estado HTTP de un error de Google (por ejemplo 401 o 429); si no lo hay, `DESCONOCIDO`. */
function estadoSeguro(error: unknown): string {
  if (typeof error === 'object' && error !== null) {
    const { status, code } = error as { status?: unknown; code?: unknown };
    for (const valor of [status, code]) {
      if (typeof valor === 'number' && Number.isInteger(valor)) {
        return String(valor);
      }
      if (typeof valor === 'string' && /^[A-Z0-9_]{1,30}$/.test(valor)) {
        return valor;
      }
    }
  }
  return 'DESCONOCIDO';
}

/**
 * Adaptador del puerto EnviadorCorreo con la API de Gmail por HTTPS (D-151): Railway bloquea el
 * SMTP. Mismas garantías que el adaptador SMTP (D-50):
 *
 * - El secreto y el token de renovación solo viven en el cliente OAuth (campo privado `#`);
 *   `toJSON` devuelve vacío para que no salgan si se serializa por error.
 * - Si el envío falla, registra **solo** un aviso con el estado HTTP (nunca el destinatario, el
 *   asunto, el cuerpo ni las credenciales) y rechaza con `CorreoNoDisponibleError` (503).
 * - Tiempo de espera acotado: si Google no responde, la API no se cuelga.
 */
export class EnviadorCorreoGmailApi implements EnviadorCorreo {
  private readonly logger = new Logger('Correo');
  readonly #remitente: string;
  readonly #cliente: ClienteHttpGmail;

  constructor(opciones: OpcionesGmailApi, cliente?: ClienteHttpGmail) {
    this.#remitente = opciones.remitente;
    if (cliente !== undefined) {
      this.#cliente = cliente;
    } else {
      const oauth = new OAuth2Client({
        clientId: opciones.clienteId,
        clientSecret: opciones.clienteSecreto,
      });
      // El cliente renueva solo el token de acceso cuando vence.
      oauth.setCredentials({ refresh_token: opciones.tokenRenovacion });
      this.#cliente = oauth;
    }
  }

  async enviar(mensaje: MensajeCorreo): Promise<void> {
    try {
      const mime = armarMensajeMime(this.#remitente, mensaje);
      await this.#cliente.request({
        url: URL_ENVIO_GMAIL,
        method: 'POST',
        data: { raw: Buffer.from(mime, 'utf8').toString('base64url') },
        timeout: ESPERA_ENVIO_MS,
      });
    } catch (error) {
      this.logger.warn(
        `No se pudo enviar un correo (error ${estadoSeguro(error)}).`,
      );
      throw new CorreoNoDisponibleError();
    }
  }

  toJSON(): Record<string, never> {
    return {};
  }
}
