import type { UnidadDeTrabajo } from '../../../../compartido/aplicacion/unidad-trabajo.puerto.js';
import { validarArchivoPdf } from '../../dominio/archivo-pdf.js';
import {
  FotosEnProcesoError,
  ImportacionNoEncontradaError,
  PdfDistintoError,
  SinFotosParaPerfilError,
} from '../../dominio/errores-importacion.js';
import { leerCatalogo } from '../../dominio/lector-catalogo.js';
import type { CalculadorTotalesImportacion } from '../calculador-totales.js';
import type { ProgramadorFotos } from '../procesador-fotos.js';
import type { CalculadorHuella } from '../puertos/calculador-huella.puerto.js';
import type { DirectorioMarcas } from '../puertos/directorio-marcas.puerto.js';
import type { ImportacionRepositorio } from '../puertos/importacion.repositorio.js';
import type { LectorPdf } from '../puertos/lector-pdf.puerto.js';
import type { VistaImportacion } from '../vista-importacion.js';

export interface DatosRecortarFotos {
  /** Vendedor del token (ya verificado por `@Roles('VENDEDOR')`). */
  idVendedor: string;
  idImportacion: string;
  /** Bytes del PDF; se procesan en memoria y se descartan (D-49). */
  contenido: Uint8Array;
}

/**
 * `POST /productos/importaciones/{id}/fotos` (D-64): vuelve a recortar las
 * fotos propuestas de una importación, `VIGENTE` o `ARCHIVADA` (p. ej. las
 * importadas antes de D-64 o un recorte `FALLIDA`). Como el PDF no se guarda,
 * el Vendedor lo sube otra vez y debe ser **el mismo** (misma huella SHA-256).
 *
 * Orden: importación del Vendedor (404, D-60), archivo (413/415/422 cifrado),
 * huella (422 `PDF_DISTINTO`), recorte en curso (409 `FOTOS_EN_PROCESO`),
 * lectura del texto (413/422 `PDF_ILEGIBLE`) y perfil (422
 * `SIN_FOTOS_PARA_PERFIL`: solo Yanbal). Marca `PROCESANDO` con la fila
 * bloqueada (dos solicitudes a la vez: una gana y la otra recibe 409) y
 * programa el recorte en segundo plano. La propuesta nueva reemplaza a la
 * anterior. No registra bitácora: no cambia productos ni borradores visibles
 * para el Cliente.
 */
export class RecortarFotosCasoUso {
  constructor(
    private readonly importaciones: ImportacionRepositorio,
    private readonly marcas: DirectorioMarcas,
    private readonly lector: LectorPdf,
    private readonly huellas: CalculadorHuella,
    private readonly unidadTrabajo: UnidadDeTrabajo,
    private readonly totales: CalculadorTotalesImportacion,
    private readonly fotos: ProgramadorFotos,
  ) {}

  async ejecutar(datos: DatosRecortarFotos): Promise<VistaImportacion> {
    const encontrada = await this.importaciones.buscarPorId(datos.idImportacion);
    // D-60: la de otro Vendedor responde 404, igual que una que no existe.
    if (encontrada === null || !encontrada.perteneceA(datos.idVendedor)) {
      throw new ImportacionNoEncontradaError();
    }
    validarArchivoPdf(datos.contenido);
    if (this.huellas.calcular(datos.contenido) !== encontrada.huella) {
      throw new PdfDistintoError();
    }
    if (encontrada.fotosEnProceso) {
      throw new FotosEnProcesoError();
    }
    const paginas = await this.lector.leer(datos.contenido);
    if (leerCatalogo(paginas).perfil !== 'YANBAL') {
      throw new SinFotosParaPerfilError();
    }

    const importacion = await this.unidadTrabajo.ejecutar(async () => {
      const actual = await this.importaciones.bloquearPorId(encontrada.id);
      if (actual === null) {
        throw new ImportacionNoEncontradaError();
      }
      if (actual.fotosEnProceso) {
        throw new FotosEnProcesoError();
      }
      await this.importaciones.marcarFotos(actual.id, 'PROCESANDO', null);
      return actual.conEstadoFotos('PROCESANDO');
    });
    this.fotos.programar({
      idImportacion: importacion.id,
      contenido: datos.contenido,
      paginas,
    });

    const marca = await this.marcas.buscarPorId(importacion.marcaId);
    if (marca === null) {
      // La clave foránea lo impide: es un fallo de integridad, no un 404.
      throw new Error('Una importación apunta a una marca que no existe.');
    }
    return {
      importacion,
      marca,
      totales: await this.totales.calcular(importacion),
    };
  }
}
