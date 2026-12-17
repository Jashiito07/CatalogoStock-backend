import { randomBytes } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { OAuth2Client } from 'google-auth-library';
import { PERMISO_ENVIO_GMAIL } from '../modulos/usuarios/infraestructura/correo/enviador-correo.gmail-api.js';

/**
 * `npm run obtener-token-gmail` (D-151): obtiene UNA vez el token de renovación de la cuenta
 * remitente (catalogostock29@gmail.com) con el permiso `gmail.send`.
 *
 * Lee GMAIL_CLIENTE_ID y GMAIL_CLIENTE_SECRETO del entorno y GMAIL_ARCHIVO_TOKEN (ruta de un
 * archivo FUERA de Git). Abre un servidor solo en 127.0.0.1, muestra la dirección de Google para
 * autorizar y, al volver, guarda `GMAIL_TOKEN_RENOVACION=…` en ese archivo. Nunca imprime el token.
 */
async function principal(): Promise<number> {
  const clienteId = process.env.GMAIL_CLIENTE_ID ?? '';
  const clienteSecreto = process.env.GMAIL_CLIENTE_SECRETO ?? '';
  const archivo = process.env.GMAIL_ARCHIVO_TOKEN ?? '';
  if (clienteId === '' || clienteSecreto === '' || archivo === '') {
    process.stderr.write(
      'Defina GMAIL_CLIENTE_ID, GMAIL_CLIENTE_SECRETO y GMAIL_ARCHIVO_TOKEN (archivo fuera de Git).\n',
    );
    return 1;
  }

  const estado = randomBytes(16).toString('hex');
  return new Promise<number>((resolver) => {
    const servidor = createServer((peticion, respuesta) => {
      const url = new URL(peticion.url ?? '/', 'http://127.0.0.1');
      if (url.pathname !== '/') {
        respuesta.writeHead(404).end();
        return;
      }
      const codigo = url.searchParams.get('code');
      if (url.searchParams.get('state') !== estado || codigo === null) {
        respuesta.writeHead(400, {
          'Content-Type': 'text/plain; charset=utf-8',
        });
        respuesta.end(
          'No se autorizó. Cierra esta pestaña y vuelve a intentarlo.',
        );
        return;
      }
      void (async () => {
        try {
          const { tokens } = await cliente.getToken(codigo);
          if (typeof tokens.refresh_token !== 'string') {
            throw new Error('Google no entregó un token de renovación.');
          }
          await writeFile(
            archivo,
            `GMAIL_TOKEN_RENOVACION=${tokens.refresh_token}\n`,
            {
              encoding: 'utf8',
              mode: 0o600,
            },
          );
          respuesta.writeHead(200, {
            'Content-Type': 'text/plain; charset=utf-8',
          });
          respuesta.end('Listo. Ya puedes cerrar esta pestaña.');
          process.stdout.write(
            'Token guardado en el archivo indicado (no se muestra).\n',
          );
          resolver(0);
        } catch {
          respuesta.writeHead(500, {
            'Content-Type': 'text/plain; charset=utf-8',
          });
          respuesta.end('No se pudo obtener el token. Vuelve a intentarlo.');
          process.stderr.write('No se pudo obtener el token de Gmail.\n');
          resolver(1);
        } finally {
          servidor.close();
        }
      })();
    });

    let cliente: OAuth2Client;
    servidor.listen(0, '127.0.0.1', () => {
      const { port } = servidor.address() as AddressInfo;
      cliente = new OAuth2Client({
        clientId: clienteId,
        clientSecret: clienteSecreto,
        redirectUri: `http://127.0.0.1:${port}/`,
      });
      const direccion = cliente.generateAuthUrl({
        access_type: 'offline',
        prompt: 'consent',
        scope: [PERMISO_ENVIO_GMAIL],
        state: estado,
      });
      process.stdout.write(
        `Abre esta dirección e ingresa con catalogostock29@gmail.com:\n${direccion}\n`,
      );
    });
  });
}

void principal().then((codigo) => {
  process.exitCode = codigo;
});
