import type { GeneradorId } from '../../../compartido/aplicacion/generador-id.puerto.js';
import type { UnidadDeTrabajo } from '../../../compartido/aplicacion/unidad-trabajo.puerto.js';
import type { Borrador } from '../dominio/borrador.js';
import { type FotoPropuesta, nombreFotoDe } from '../dominio/foto-propuesta.js';
import {
  type BorradorParaFoto,
  planificarFotos,
} from '../dominio/fotos-borradores.js';
import type { PaginaTexto } from '../dominio/texto-pagina.js';
import type { AlmacenFotosImportacion } from './puertos/almacen-fotos.puerto.js';
import type { BorradorRepositorio } from './puertos/borrador.repositorio.js';
import type { ExtractorFotosPdf } from './puertos/extractor-fotos.puerto.js';
import type { ImportacionRepositorio } from './puertos/importacion.repositorio.js';
import type { RegistroTecnico } from './puertos/registro-tecnico.puerto.js';

/** Un recorte de fotos pendiente (D-64). */
export interface TrabajoFotos {
  idImportacion: string;
  /**
   * Bytes del PDF: solo viven en memoria mientras el trabajo espera y se
   * procesa; nunca se escriben en disco (D-49, D-64).
   */
  contenido: Uint8Array;
  /** Texto con posición de cada página, ya leído por quien programa el trabajo. */
  paginas: readonly PaginaTexto[];
}

/** Lo que necesitan los casos de uso que lanzan un recorte de fotos. */
export interface ProgramadorFotos {
  /** Encola el trabajo y vuelve enseguida; nunca lanza. */
  programar(trabajo: TrabajoFotos): void;
}

/** La importación se eliminó mientras se recortaban sus fotos: no hay nada que marcar. */
class ImportacionDesaparecidaError extends Error {
  constructor() {
    super('La importación ya no existe.');
    this.name = 'ImportacionDesaparecidaError';
  }
}

function paraFoto(borrador: Borrador): BorradorParaFoto {
  return {
    id: borrador.id,
    pagina: borrador.pagina,
    posicion: borrador.posicion,
    codigo: borrador.codigo,
    precio: borrador.precio === null ? null : borrador.precio.aTexto(),
    advertencias: borrador.advertencias,
  };
}

function nombreDeError(error: unknown): string {
  return error instanceof Error ? error.name : 'error';
}

/**
 * Recorte de las fotos propuestas **en segundo plano** (D-64). El análisis del
 * PDF (60 s como máximo) no espera a las fotos: el caso de uso confirma la
 * importación y luego programa el trabajo aquí.
 *
 * - Cola en memoria, **un trabajo a la vez** (cadena de promesas): recortar un
 *   catálogo real toma unos 45 s y mucha memoria.
 * - Cada trabajo: `PROCESANDO` → plan del dominio → recorte (puerto) → un
 *   archivo **por borrador** (las variantes reciben una copia: quitar una foto
 *   nunca rompe otra) → en una transacción, la foto de cada borrador y
 *   `LISTA` con `fotosPropuestas` → recién entonces se borran los archivos de
 *   la propuesta anterior. Los borradores `DESCARTADO` no reciben foto.
 * - Ante cualquier error: `FALLIDA`, se borran los archivos ya escritos y se
 *   registra una advertencia sin datos (solo la clase del error). Nunca lanza.
 * - Si la importación se elimina a mitad del trabajo, se descarta en silencio.
 */
export class ProcesadorFotosImportacion implements ProgramadorFotos {
  private cola: Promise<void> = Promise.resolve();
  /** Importaciones con un trabajo en cola o en curso (id → cantidad de trabajos). */
  private readonly enCola = new Map<string, number>();
  private detenido = false;

  constructor(
    private readonly importaciones: ImportacionRepositorio,
    private readonly borradores: BorradorRepositorio,
    private readonly extractor: ExtractorFotosPdf,
    private readonly almacen: AlmacenFotosImportacion,
    private readonly generadorId: GeneradorId,
    private readonly unidadTrabajo: UnidadDeTrabajo,
    private readonly registro: RegistroTecnico,
  ) {}

  programar(trabajo: TrabajoFotos): void {
    if (this.detenido) {
      // El servidor se está cerrando: queda en `PROCESANDO` y al arrancar pasa a `FALLIDA`.
      return;
    }
    this.contar(trabajo.idImportacion, 1);
    this.cola = this.cola
      .then(() => this.procesar(trabajo))
      .catch(() => undefined)
      .finally(() => {
        this.contar(trabajo.idImportacion, -1);
      });
  }

  /** Ids de las importaciones con un trabajo en cola o en curso en este proceso. */
  get importacionesEnCola(): string[] {
    return [...this.enCola.keys()];
  }

  /** Se resuelve cuando no queda ningún trabajo en cola ni en curso (también los que se agreguen mientras espera). */
  async esperarInactivo(): Promise<void> {
    let actual: Promise<void>;
    do {
      actual = this.cola;
      await actual;
    } while (actual !== this.cola);
  }

  /** Al cerrar el servidor: no se aceptan trabajos nuevos y los que esperaban no empiezan. */
  detener(): void {
    this.detenido = true;
  }

  /**
   * Al arrancar el servidor (D-64): las importaciones que quedaron en
   * `PROCESANDO` (se reinició a mitad de un recorte) pasan a `FALLIDA`, salvo
   * las que este proceso ya tiene en cola. Devuelve cuántas cambió.
   */
  recuperarInterrumpidas(): Promise<number> {
    return this.importaciones.marcarFotosInterrumpidas(this.importacionesEnCola);
  }

  private contar(idImportacion: string, cambio: number): void {
    const cantidad = (this.enCola.get(idImportacion) ?? 0) + cambio;
    if (cantidad > 0) {
      this.enCola.set(idImportacion, cantidad);
    } else {
      this.enCola.delete(idImportacion);
    }
  }

  /** Un trabajo completo; nunca lanza. */
  private async procesar(trabajo: TrabajoFotos): Promise<void> {
    if (this.detenido) {
      return;
    }
    const { idImportacion } = trabajo;
    const escritos: string[] = [];
    let confirmado = false;
    try {
      if (!(await this.importaciones.marcarFotos(idImportacion, 'PROCESANDO', null))) {
        return;
      }
      const nuevas = await this.recortar(trabajo, escritos);
      const { reemplazadas, sobrantes } = await this.unidadTrabajo.ejecutar(() =>
        this.guardarPropuesta(idImportacion, nuevas),
      );
      confirmado = true;
      // Ya confirmada la propuesta nueva: los archivos viejos y los de borradores que ya no existen sobran.
      for (const nombre of [...reemplazadas, ...sobrantes]) {
        await this.almacen.eliminar(nombre);
      }
    } catch (error) {
      if (!confirmado) {
        for (const nombre of escritos) {
          await this.almacen.eliminar(nombre);
        }
      }
      if (error instanceof ImportacionDesaparecidaError) {
        return;
      }
      this.registro.advertir(
        `No se pudieron recortar las fotos de una importación (${nombreDeError(error)}).`,
      );
      try {
        await this.importaciones.marcarFotos(idImportacion, 'FALLIDA', null);
      } catch (otro) {
        this.registro.advertir(
          `No se pudo marcar como fallido el recorte de fotos (${nombreDeError(otro)}).`,
        );
      }
    }
  }

  /**
   * Plan del dominio, recorte y un archivo por borrador no descartado. Anota
   * cada archivo en `escritos` **antes** de escribirlo, para poder borrarlo si
   * algo falla después.
   */
  private async recortar(
    trabajo: TrabajoFotos,
    escritos: string[],
  ): Promise<Map<string, FotoPropuesta>> {
    const borradores = await this.borradores.listarDeImportacion(
      trabajo.idImportacion,
    );
    // Los descartados también cuentan para la geometría (su texto ocupa la página).
    const planes = planificarFotos(trabajo.paginas, borradores.map(paraFoto));
    const nuevas = new Map<string, FotoPropuesta>();
    if (!planes.some((plan) => plan.heredaDe === null)) {
      return nuevas;
    }
    const recortes = await this.extractor.recortar(trabajo.contenido, planes);
    const conFoto = new Set(
      borradores.filter((b) => b.estado !== 'DESCARTADO').map((b) => b.id),
    );
    for (const plan of planes) {
      const contenido = recortes.get(plan.heredaDe ?? plan.idBorrador);
      if (!conFoto.has(plan.idBorrador) || contenido === undefined) {
        continue;
      }
      const nombreArchivo = nombreFotoDe(this.generadorId.generar());
      escritos.push(nombreArchivo);
      await this.almacen.guardar(nombreArchivo, contenido);
      nuevas.set(plan.idBorrador, {
        nombreArchivo,
        heredada: plan.heredaDe !== null,
      });
    }
    return nuevas;
  }

  /**
   * Dentro de la transacción: bloquea la importación (serializa con su
   * eliminación), reemplaza la foto de cada borrador y marca `LISTA`. Devuelve
   * los archivos que sobran: los de la propuesta anterior y los nuevos de
   * borradores que ya no existen.
   */
  private async guardarPropuesta(
    idImportacion: string,
    nuevas: ReadonlyMap<string, FotoPropuesta>,
  ): Promise<{ reemplazadas: string[]; sobrantes: string[] }> {
    if ((await this.importaciones.bloquearPorId(idImportacion)) === null) {
      throw new ImportacionDesaparecidaError();
    }
    const actuales = await this.borradores.listarDeImportacion(idImportacion);
    const reemplazadas: string[] = [];
    const guardadas = new Set<string>();
    for (const borrador of actuales) {
      const nueva = nuevas.get(borrador.id) ?? null;
      if (borrador.foto === null && nueva === null) {
        continue;
      }
      if (borrador.foto !== null) {
        reemplazadas.push(borrador.foto.nombreArchivo);
      }
      if (await this.borradores.guardarFoto(borrador.id, nueva)) {
        if (nueva !== null) {
          guardadas.add(borrador.id);
        }
      }
    }
    if (!(await this.importaciones.marcarFotos(idImportacion, 'LISTA', guardadas.size))) {
      throw new ImportacionDesaparecidaError();
    }
    const sobrantes = [...nuevas]
      .filter(([idBorrador]) => !guardadas.has(idBorrador))
      .map(([, foto]) => foto.nombreArchivo);
    return { reemplazadas, sobrantes };
  }
}
