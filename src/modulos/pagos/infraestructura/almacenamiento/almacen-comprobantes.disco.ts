import { createReadStream } from 'node:fs';
import { mkdir, stat, unlink, writeFile } from 'node:fs/promises';
import { join, resolve, sep } from 'node:path';
import { Logger } from '@nestjs/common';
import type {
  AlmacenComprobantes,
  ArchivoComprobante,
} from '../../aplicacion/puertos/pagos.puertos.js';
import { FORMATO_NOMBRE_COMPROBANTE } from '../../dominio/pago.js';

/** Subcarpeta de `RUTA_ALMACENAMIENTO` donde viven los comprobantes (PA-13). */
export const CARPETA_COMPROBANTES = 'comprobantes';

function esErrorDeSistema(error: unknown, codigo: string): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && (error as { code: unknown }).code === codigo;
}

/**
 * Comprobantes en la carpeta **privada** del servidor (PA-13, RNF-04; D-122): no hay ninguna ruta
 * pública ni estática hacia `<RUTA_ALMACENAMIENTO>/comprobantes/`; solo se leen por el endpoint con
 * sesión que comprueba al dueño. Solo se aceptan nombres `<uuid>.<jpg|png|pdf>` (sin path
 * traversal) y nunca se registran rutas ni el contenido en los logs.
 */
export class AlmacenComprobantesDisco implements AlmacenComprobantes {
  private readonly carpeta: string;
  private readonly logger = new Logger('AlmacenComprobantes');

  constructor(rutaAlmacenamiento: string) {
    this.carpeta = resolve(rutaAlmacenamiento, CARPETA_COMPROBANTES);
  }

  private rutaDe(nombreArchivo: string): string {
    if (!FORMATO_NOMBRE_COMPROBANTE.test(nombreArchivo)) {
      throw new Error('Nombre de archivo de comprobante no válido.');
    }
    const ruta = resolve(join(this.carpeta, nombreArchivo));
    if (!ruta.startsWith(this.carpeta + sep)) {
      throw new Error('Nombre de archivo de comprobante no válido.');
    }
    return ruta;
  }

  async guardar(nombreArchivo: string, contenido: Uint8Array): Promise<void> {
    const ruta = this.rutaDe(nombreArchivo);
    await mkdir(this.carpeta, { recursive: true });
    // `wx`: nunca sobrescribe un archivo existente.
    await writeFile(ruta, contenido, { flag: 'wx' });
  }

  async eliminar(nombreArchivo: string): Promise<void> {
    try {
      await unlink(this.rutaDe(nombreArchivo));
    } catch (error) {
      if (!esErrorDeSistema(error, 'ENOENT')) {
        this.logger.warn('No se pudo borrar un comprobante que no llegó a registrarse.');
      }
    }
  }

  async abrir(nombreArchivo: string): Promise<ArchivoComprobante | null> {
    const ruta = this.rutaDe(nombreArchivo);
    try {
      const datos = await stat(ruta);
      if (!datos.isFile()) {
        return null;
      }
      return { contenido: createReadStream(ruta), tamanioBytes: datos.size };
    } catch (error) {
      if (esErrorDeSistema(error, 'ENOENT')) {
        return null;
      }
      throw error;
    }
  }
}
