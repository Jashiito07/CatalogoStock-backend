import { Logger } from '@nestjs/common';
import { vi } from 'vitest';
import { CorreoNoDisponibleError } from '../../dominio/errores-correo.js';
import {
  armarMensajeMime,
  EnviadorCorreoGmailApi,
  URL_ENVIO_GMAIL,
  type ClienteHttpGmail,
  type OpcionesGmailApi,
} from './enviador-correo.gmail-api.js';

/** Todo es falso: ninguna cuenta ni credencial reales; el cliente HTTP es un doble. */
const OPCIONES: OpcionesGmailApi = {
  clienteId: '000000000000-falso.apps.googleusercontent.com',
  clienteSecreto: 'secreto-de-cliente-falso',
  tokenRenovacion: 'token-de-renovacion-falso',
  remitente: 'CatálogoStock <cuenta.falsa@ejemplo.test>',
};

const MENSAJE = {
  para: 'maria@ejemplo.test',
  asunto: 'Tu código de CatálogoStock',
  texto: 'Tu código es: 482913',
  html: '<p>482913</p>',
};

function decodificarParte(mime: string, tipo: string): string {
  const inicio = mime.indexOf(`Content-Type: ${tipo}`);
  const cuerpo = mime.slice(inicio).split('\r\n\r\n')[1].split('\r\n--')[0];
  return Buffer.from(cuerpo.replace(/\r\n/g, ''), 'base64').toString('utf8');
}

describe('D-151: correo por la API de Gmail (cliente simulado)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('envía por HTTPS a la API de Gmail un MIME con remitente, destinatario, asunto, texto y HTML', async () => {
    const request = vi.fn<ClienteHttpGmail['request']>().mockResolvedValue({});
    await new EnviadorCorreoGmailApi(OPCIONES, { request }).enviar(MENSAJE);

    expect(request).toHaveBeenCalledTimes(1);
    const opciones = request.mock.calls[0][0];
    expect(opciones.url).toBe(URL_ENVIO_GMAIL);
    expect(opciones.method).toBe('POST');
    expect(opciones.timeout).toBeGreaterThan(0);
    const mime = Buffer.from(opciones.data.raw, 'base64url').toString('utf8');
    expect(mime).toContain(
      `From: =?UTF-8?B?${Buffer.from('CatálogoStock').toString('base64')}?= <cuenta.falsa@ejemplo.test>`,
    );
    expect(mime).toContain('To: maria@ejemplo.test');
    expect(mime).toContain(
      `Subject: =?UTF-8?B?${Buffer.from(MENSAJE.asunto).toString('base64')}?=`,
    );
    expect(decodificarParte(mime, 'text/plain')).toBe(MENSAJE.texto);
    expect(decodificarParte(mime, 'text/html')).toBe(MENSAJE.html);
  });

  it('si Google falla, rechaza con CORREO_NO_DISPONIBLE y el log no expone datos ni credenciales', async () => {
    const aviso = vi
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
    const request = vi.fn<ClienteHttpGmail['request']>().mockRejectedValue(
      Object.assign(new Error('invalid_grant token-de-renovacion-falso'), {
        status: 400,
      }),
    );

    await expect(
      new EnviadorCorreoGmailApi(OPCIONES, { request }).enviar(MENSAJE),
    ).rejects.toBeInstanceOf(CorreoNoDisponibleError);
    const registro = aviso.mock.calls
      .map((llamada) => llamada.map(String).join(' '))
      .join('\n');
    expect(registro).toContain('error 400');
    for (const dato of [
      'maria@ejemplo.test',
      '482913',
      'token-de-renovacion-falso',
      'secreto-de-cliente-falso',
      'invalid_grant',
    ]) {
      expect(registro).not.toContain(dato);
    }
  });

  it('no se serializa con sus credenciales', () => {
    const enviador = new EnviadorCorreoGmailApi(OPCIONES, {
      request: vi.fn<ClienteHttpGmail['request']>(),
    });
    expect(JSON.stringify(enviador)).toBe('{}');
  });

  it('rechaza saltos de línea en el destinatario o el asunto (sin inyección de encabezados)', () => {
    expect(() =>
      armarMensajeMime(OPCIONES.remitente, {
        ...MENSAJE,
        para: 'a@ejemplo.test\r\nBcc: b@ejemplo.test',
      }),
    ).toThrow('Encabezado de correo no válido.');
    expect(() =>
      armarMensajeMime(OPCIONES.remitente, {
        ...MENSAJE,
        asunto: 'Hola\nBcc: x',
      }),
    ).toThrow('Encabezado de correo no válido.');
  });

  it('deja sin codificar un asunto y un remitente sin tildes', () => {
    const mime = armarMensajeMime(
      'Tienda <t@ejemplo.test>',
      { ...MENSAJE, asunto: 'Hola' },
      'f',
    );
    expect(mime).toContain('From: Tienda <t@ejemplo.test>');
    expect(mime).toContain('Subject: Hola');
    expect(mime).toContain('boundary="f"');
  });
});
