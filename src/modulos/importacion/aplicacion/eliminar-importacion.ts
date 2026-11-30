import type { ServicioAuditoria } from '../../auditoria/index.js';
import type { Importacion } from '../dominio/importacion.js';
import type { AlmacenFotosImportacion } from './puertos/almacen-fotos.puerto.js';
import type { BorradorRepositorio } from './puertos/borrador.repositorio.js';
import type { ImportacionRepositorio } from './puertos/importacion.repositorio.js';

/** Por qué se eliminó una importación (bitácora `IMPORTACION_ELIMINADA`, D-57). */
export type MotivoEliminacion = 'MANUAL' | 'RETENCION';

/** Resultado de `eliminarImportacion`. */
export interface ResultadoEliminacion {
  /** `false` si la fila ya no existía (otra eliminación ganó). */
  eliminada: boolean;
  /**
   * Archivos de las fotos propuestas de sus borradores (D-64): se borran del
   * disco **después** de confirmar la transacción (`borrarFotos`).
   */
  fotos: string[];
}

/**
 * Elimina una importación y sus borradores y deja la bitácora
 * `IMPORTACION_ELIMINADA` (`idImportacion`, `motivo`, `borradores`; sin nombre
 * de archivo ni contenido, D-20). **Nunca toca productos**: los borradores
 * aprobados solo guardan una referencia al producto, que no se borra (D-57);
 * las imágenes que un producto recibió de una foto propuesta son suyas y
 * tampoco se tocan (D-64). Se llama dentro de una unidad de trabajo, con la
 * fila de la importación ya bloqueada (`bloquearPorId`). Devuelve si se
 * eliminó y los archivos de fotos propuestas que hay que borrar al confirmar.
 */
export async function eliminarImportacion(
  dependencias: {
    importaciones: ImportacionRepositorio;
    borradores: BorradorRepositorio;
    auditoria: ServicioAuditoria;
  },
  importacion: Importacion,
  motivo: MotivoEliminacion,
  idUsuario: string | null,
): Promise<ResultadoEliminacion> {
  const fotos = await dependencias.borradores.fotosDeImportacion(importacion.id);
  const borradores = await dependencias.borradores.eliminarDeImportacion(
    importacion.id,
  );
  if (!(await dependencias.importaciones.eliminar(importacion.id))) {
    return { eliminada: false, fotos: [] };
  }
  await dependencias.auditoria.registrar({
    accion: 'IMPORTACION_ELIMINADA',
    idUsuario,
    entidad: 'IMPORTACION',
    idEntidad: importacion.id,
    detalle: { idImportacion: importacion.id, motivo, borradores },
  });
  return { eliminada: true, fotos };
}

/**
 * Borra del disco los archivos de las fotos propuestas de una importación ya
 * eliminada (D-64). Se llama **después** de confirmar la transacción: si se
 * deshace, los archivos siguen siendo de sus borradores. Nunca falla.
 */
export async function borrarFotos(
  almacen: AlmacenFotosImportacion,
  fotos: readonly string[],
): Promise<void> {
  for (const nombre of fotos) {
    await almacen.eliminar(nombre);
  }
}
