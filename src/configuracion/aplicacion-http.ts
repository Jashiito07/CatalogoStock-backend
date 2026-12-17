import { type INestApplication, RequestMethod } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
import { RUTAS_PAGINAS_POLITICAS } from '../modulos/politicas/dominio/documentos-politicas.js';
import { FiltroErrores } from '../compartido/presentacion/filtro-errores.js';
import { crearValidationPipe } from '../compartido/presentacion/validacion.js';

export const PREFIJO_API = 'api/v1';

/** S-16: la API no usa cámara, micrófono, ubicación ni pagos del navegador. */
export const POLITICA_PERMISOS =
  'camera=(), microphone=(), geolocation=(), payment=()';

export interface OpcionesAplicacionHttp {
  /** Proxies de confianza delante de la API (`PROXY_SALTOS_CONFIABLES`). */
  saltosProxyConfiables?: number;
}

/**
 * Configuración HTTP común de la API. La usan `main.ts` y las pruebas e2e,
 * para que estas prueben exactamente lo mismo que se despliega.
 */
export function configurarAplicacionHttp(
  app: INestApplication,
  origenesCors: string[],
  opciones: OpcionesAplicacionHttp = {},
): void {
  // D-17: detrás de un proxy, el límite de intentos debe usar la IP real del
  // cliente. Solo se confía en `X-Forwarded-For` si se declaran proxies.
  const saltosProxy = opciones.saltosProxyConfiables ?? 0;
  if (saltosProxy > 0) {
    const express: { set(nombre: string, valor: number): void } = app
      .getHttpAdapter()
      .getInstance();
    express.set('trust proxy', saltosProxy);
  }
  // RF-USU-07: las páginas públicas de las políticas se sirven en
  // `/politicas/...`, fuera del prefijo de la API (`/api/v1/politicas` sí lo lleva).
  app.setGlobalPrefix(PREFIJO_API, {
    exclude: RUTAS_PAGINAS_POLITICAS.map((ruta) => ({
      path: ruta.slice(1),
      method: RequestMethod.GET,
    })),
  });
  app.use(helmet());
  // S-16: ninguna respuesta de la API se guarda en cachés (incluye los tokens
  // del ingreso). Las rutas de archivos (imágenes, catálogos) fijan su propia
  // caché después y la reemplazan. Permissions-Policy apaga funciones del
  // navegador que la API no usa.
  const prefijoApi = `/${PREFIJO_API}/`;
  app.use(
    (solicitud: Request, respuesta: Response, siguiente: NextFunction) => {
      respuesta.setHeader('Permissions-Policy', POLITICA_PERMISOS);
      if (solicitud.path.startsWith(prefijoApi)) {
        respuesta.setHeader('Cache-Control', 'no-store');
      }
      siguiente();
    },
  );
  app.enableCors({
    origin: origenesCors,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  });
  app.useGlobalPipes(crearValidationPipe());
  app.useGlobalFilters(new FiltroErrores());
}
