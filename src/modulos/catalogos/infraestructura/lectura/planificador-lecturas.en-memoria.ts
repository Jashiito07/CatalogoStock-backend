import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { LeerCodigosCatalogoCasoUso } from '../../aplicacion/casos-uso/leer-codigos-catalogo.caso-uso.js';
import { GenerarPaginasCatalogoCasoUso } from '../../aplicacion/casos-uso/paginas-catalogo.caso-uso.js';
import {
  CATALOGO_REPOSITORIO,
  type CatalogoRepositorio,
} from '../../aplicacion/puertos/catalogo.repositorio.js';
import type { PlanificadorLecturas } from '../../aplicacion/puertos/planificador-lecturas.puerto.js';

/** Al arrancar, retoma las lecturas pendientes después de una breve espera. */
const ESPERA_AL_ARRANCAR_MS = 5_000;

/**
 * Cola en memoria de lecturas de PDF (D-91), sin dependencias nuevas: una a la vez, en
 * el orden en que llegan, sin repetir un catálogo que ya está en cola. Lo que se pierda
 * al reiniciar queda `PENDIENTE` o `PROCESANDO` en la base y se retoma al arrancar.
 * El log técnico no incluye contenido del PDF ni datos personales.
 */
@Injectable()
export class PlanificadorLecturasEnMemoria
  implements PlanificadorLecturas, OnApplicationBootstrap, OnApplicationShutdown
{
  private readonly logger = new Logger('LecturaCatalogos');
  /** Tareas en orden: leer los códigos y luego dibujar las páginas (D-119). */
  private readonly cola: { id: string; tarea: 'lectura' | 'paginas' }[] = [];
  private enCurso: Promise<void> | null = null;
  private temporizador: NodeJS.Timeout | undefined;
  private cerrado = false;

  constructor(
    @Inject(LeerCodigosCatalogoCasoUso)
    private readonly leer: LeerCodigosCatalogoCasoUso,
    @Inject(GenerarPaginasCatalogoCasoUso)
    private readonly paginas: GenerarPaginasCatalogoCasoUso,
    @Inject(CATALOGO_REPOSITORIO)
    private readonly catalogos: CatalogoRepositorio,
  ) {}

  onApplicationBootstrap(): void {
    this.temporizador = setTimeout(() => void this.retomarPendientes(), ESPERA_AL_ARRANCAR_MS);
    this.temporizador.unref();
  }

  onApplicationShutdown(): void {
    this.cerrado = true;
    clearTimeout(this.temporizador);
    this.cola.length = 0;
  }

  /** Lee los códigos del catálogo y después dibuja sus páginas para la revista (D-119). */
  programar(idCatalogo: string): void {
    this.encolar(idCatalogo, 'lectura');
    this.encolar(idCatalogo, 'paginas');
  }

  /** D-119: solo dibujar las páginas (catálogos ya leídos antes de esta versión). */
  programarPaginas(idCatalogo: string): void {
    this.encolar(idCatalogo, 'paginas');
  }

  private encolar(id: string, tarea: 'lectura' | 'paginas'): void {
    if (this.cerrado || this.cola.some((t) => t.id === id && t.tarea === tarea)) {
      return;
    }
    this.cola.push({ id, tarea });
    this.enCurso ??= this.procesar().finally(() => {
      this.enCurso = null;
    });
  }

  /** Espera a que la cola quede vacía. Público para las pruebas. */
  async esperarInactivo(): Promise<void> {
    while (this.enCurso !== null) {
      await this.enCurso;
    }
  }

  /** Pone en cola los catálogos que quedaron sin leer. Público para las pruebas. */
  async retomarPendientes(): Promise<void> {
    try {
      const conLectura = await this.catalogos.listarConLecturaPendiente();
      for (const catalogo of conLectura) {
        this.programar(catalogo.id);
      }
      for (const catalogo of await this.catalogos.listarConPaginasPendientes()) {
        this.programarPaginas(catalogo.id);
      }
    } catch (error) {
      const clase = error instanceof Error ? error.name : typeof error;
      this.logger.warn(`No se pudieron retomar las lecturas pendientes (${clase}).`);
    }
  }

  private async procesar(): Promise<void> {
    let siguiente = this.cola.shift();
    while (siguiente !== undefined && !this.cerrado) {
      const { id, tarea } = siguiente;
      try {
        if (tarea === 'lectura') {
          const resultado = await this.leer.ejecutar(id);
          if (resultado.estado === 'LISTA') {
            this.logger.log(`Catálogo ${id}: ${resultado.codigos} códigos leídos.`);
          } else if (resultado.estado === 'FALLIDA') {
            this.logger.warn(`Catálogo ${id}: lectura fallida (${resultado.motivo}).`);
          }
        } else {
          const resultado = await this.paginas.ejecutar(id);
          if (resultado.estado === 'LISTA') {
            this.logger.log(`Catálogo ${id}: ${resultado.paginas} páginas dibujadas.`);
          } else if (resultado.estado === 'FALLIDA') {
            this.logger.warn(`Catálogo ${id}: páginas fallidas (${resultado.motivo}).`);
          }
        }
      } catch (error) {
        const clase = error instanceof Error ? error.name : typeof error;
        this.logger.warn(`Catálogo ${id}: la tarea ${tarea} no terminó (${clase}).`);
      }
      siguiente = this.cola.shift();
    }
  }
}
