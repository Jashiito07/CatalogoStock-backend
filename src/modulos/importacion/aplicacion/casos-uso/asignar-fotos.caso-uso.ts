import { ImportacionNoEncontradaError } from '../../dominio/errores-importacion.js';
import type { AsignadorFotos } from '../asignador-fotos.js';
import type { BorradorRepositorio } from '../puertos/borrador.repositorio.js';
import type { ImportacionRepositorio } from '../puertos/importacion.repositorio.js';

/** Respuesta de `POST /productos/importaciones/{id}/fotos/asignar`. */
export interface ResultadoAsignacionFotos {
  /** Productos que recibieron la foto propuesta de su borrador. */
  asignadas: number;
  /** Borradores aprobados con foto cuyo producto ya tenía imágenes (o cuya foto no se pudo usar). */
  omitidas: number;
}

/**
 * `POST /productos/importaciones/{id}/fotos/asignar` (D-64): para los
 * borradores **ya aprobados** de la importación que tienen foto propuesta, la
 * pasa a su producto si este no tiene imágenes (p. ej. los aprobados antes de
 * que terminara el recorte, o los de una importación archivada). Cada foto se
 * procesa como cualquier imagen (D-62) con su `IMAGEN_AGREGADA`. 404 si la
 * importación no existe o es de otro Vendedor (D-60). Es idempotente: una
 * segunda llamada no agrega nada (los productos ya tienen imagen).
 */
export class AsignarFotosCasoUso {
  constructor(
    private readonly importaciones: ImportacionRepositorio,
    private readonly borradores: BorradorRepositorio,
    private readonly fotos: AsignadorFotos,
  ) {}

  async ejecutar(
    idImportacion: string,
    idVendedor: string,
  ): Promise<ResultadoAsignacionFotos> {
    const importacion = await this.importaciones.buscarPorId(idImportacion);
    // D-60: la de otro Vendedor responde 404, igual que una que no existe.
    if (importacion === null || !importacion.perteneceA(idVendedor)) {
      throw new ImportacionNoEncontradaError();
    }
    const aprobados = await this.borradores.listarTodos({
      idImportacion: importacion.id,
      estado: 'APROBADO',
    });
    const resultado: ResultadoAsignacionFotos = { asignadas: 0, omitidas: 0 };
    for (const borrador of aprobados) {
      if (borrador.foto === null || borrador.idProducto === null) {
        continue;
      }
      if (
        await this.fotos.asignar(idVendedor, borrador.idProducto, borrador.foto)
      ) {
        resultado.asignadas++;
      } else {
        resultado.omitidas++;
      }
    }
    return resultado;
  }
}
