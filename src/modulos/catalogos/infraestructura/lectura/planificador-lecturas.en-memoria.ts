import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { LeerCodigosCatalogoCasoUso } from '../../aplicacion/casos-uso/leer-codigos-catalogo.caso-uso.js';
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
  private readonly cola: string[] = [];
  private enCurso: Promise<void> | null = null;
  private temporizador: NodeJS.Timeout | undefined;
  private cerrado = false;

  constructor(
    @Inject(LeerCodigosCatalogoCasoUso)
    private readonly leer: LeerCodigosCatalogoCasoUso,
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

  programar(idCatalogo: string): void {
    if (this.cerrado || this.cola.includes(idCatalogo)) {
      return;
    }
    this.cola.push(idCatalogo);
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
      for (const catalogo of await this.catalogos.listarConLecturaPendiente()) {
        this.programar(catalogo.id);
      }
    } catch (error) {
      const clase = error instanceof Error ? error.name : typeof error;
      this.logger.warn(`No se pudieron retomar las lecturas pendientes (${clase}).`);
    }
  }

  private async procesar(): Promise<void> {
    let id = this.cola.shift();
    while (id !== undefined && !this.cerrado) {
      try {
        const resultado = await this.leer.ejecutar(id);
        if (resultado.estado === 'LISTA') {
          this.logger.log(`Catálogo ${id}: ${resultado.codigos} códigos leídos.`);
        } else if (resultado.estado === 'FALLIDA') {
          this.logger.warn(`Catálogo ${id}: lectura fallida (${resultado.motivo}).`);
        }
      } catch (error) {
        const clase = error instanceof Error ? error.name : typeof error;
        this.logger.warn(`Catálogo ${id}: la lectura no terminó (${clase}).`);
      }
      id = this.cola.shift();
    }
  }
}
