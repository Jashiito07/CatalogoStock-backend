import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import { join, resolve, sep } from 'node:path';
import { Logger } from '@nestjs/common';
import type { AlmacenFotosImportacion } from '../../aplicacion/puertos/almacen-fotos.puerto.js';
import {
  CARPETA_FOTOS_IMPORTACION,
  esNombreFotoValido,
} from '../../dominio/foto-propuesta.js';

function esErrorDeSistema(error: unknown, codigo: string): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code: unknown }).code === codigo
  );
}

/**
 * Adaptador del puerto AlmacenFotosImportacion en el disco del servidor (D-46,
 * D-64). Las fotos propuestas viven en `<RUTA_ALMACENAMIENTO>/importaciones/`
 * (fuera de Git) y solo se accede a ellas por nombre `<uuid>.jpg`: cualquier
 * otro nombre se rechaza antes de tocar el disco (sin path traversal) y la
 * ruta resultante se comprueba dentro de la carpeta. Nunca se registran rutas
 * ni nombres de archivo en los logs.
 */
export class AlmacenFotosImportacionDisco implements AlmacenFotosImportacion {
  private readonly carpeta: string;
  private readonly logger = new Logger('AlmacenFotosImportacion');

  constructor(rutaAlmacenamiento: string) {
    this.carpeta = resolve(rutaAlmacenamiento, CARPETA_FOTOS_IMPORTACION);
  }

  /** Ruta del archivo; lanza si el nombre no es `<uuid>.jpg` o se sale de la carpeta. */
  private rutaDe(nombreArchivo: string): string {
    if (!esNombreFotoValido(nombreArchivo)) {
      throw new Error('Nombre de archivo de foto no válido.');
    }
    const ruta = resolve(join(this.carpeta, nombreArchivo));
    if (!ruta.startsWith(this.carpeta + sep)) {
      throw new Error('Nombre de archivo de foto no válido.');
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
      if (esErrorDeSistema(error, 'ENOENT')) {
        return;
      }
      // Un archivo huérfano no debe romper la operación que ya se confirmó.
      this.logger.warn(
        `No se pudo borrar el archivo de una foto propuesta (${error instanceof Error ? error.name : 'error'}).`,
      );
    }
  }

  async leer(nombreArchivo: string): Promise<Uint8Array | null> {
    try {
      return await readFile(this.rutaDe(nombreArchivo));
    } catch (error) {
      if (esErrorDeSistema(error, 'ENOENT')) {
        return null;
      }
      throw error;
    }
  }
}
