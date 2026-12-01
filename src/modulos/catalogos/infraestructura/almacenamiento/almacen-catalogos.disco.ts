import { createReadStream } from 'node:fs';
import { mkdir, stat, unlink, writeFile } from 'node:fs/promises';
import { join, resolve, sep } from 'node:path';
import { Logger } from '@nestjs/common';
import type {
  AlmacenCatalogos,
  ArchivoCatalogo,
} from '../../aplicacion/puertos/almacen-catalogos.puerto.js';
import {
  CARPETA_CATALOGOS,
  esNombreArchivoCatalogo,
} from '../../dominio/catalogo.js';

function esErrorDeSistema(error: unknown, codigo: string): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code: unknown }).code === codigo
  );
}

/**
 * Adaptador del puerto AlmacenCatalogos en el disco del servidor (D-65, como
 * las imágenes de D-46). Los PDF viven en `<RUTA_ALMACENAMIENTO>/catalogos/`
 * (fuera de Git) y solo se accede a ellos por nombre `<uuid>.pdf`: cualquier
 * otro nombre se rechaza antes de tocar el disco (sin path traversal) y la
 * ruta resultante se comprueba dentro de la carpeta. Nunca se registran rutas
 * completas en logs.
 *
 * La lectura es por partes (`createReadStream`): un PDF de 60 MB no se carga
 * entero en memoria al descargarlo.
 */
export class AlmacenCatalogosDisco implements AlmacenCatalogos {
  private readonly carpeta: string;
  private readonly logger = new Logger('AlmacenCatalogos');

  constructor(rutaAlmacenamiento: string) {
    this.carpeta = resolve(rutaAlmacenamiento, CARPETA_CATALOGOS);
  }

  /** Ruta del archivo; lanza si el nombre no es `<uuid>.pdf` o se sale de la carpeta. */
  private rutaDe(nombreArchivo: string): string {
    if (!esNombreArchivoCatalogo(nombreArchivo)) {
      throw new Error('Nombre de archivo de catálogo no válido.');
    }
    const ruta = resolve(join(this.carpeta, nombreArchivo));
    if (!ruta.startsWith(this.carpeta + sep)) {
      throw new Error('Nombre de archivo de catálogo no válido.');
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
      // La fila ya no existe: un archivo huérfano no debe romper la operación.
      this.logger.warn(
        `No se pudo borrar el archivo del catálogo ${nombreArchivo}.`,
      );
    }
  }

  async abrir(nombreArchivo: string): Promise<ArchivoCatalogo | null> {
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
