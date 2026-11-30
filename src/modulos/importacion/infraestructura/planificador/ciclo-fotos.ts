import {
  type BeforeApplicationShutdown,
  Logger,
  type OnApplicationBootstrap,
} from '@nestjs/common';
import type { ProcesadorFotosImportacion } from '../../aplicacion/procesador-fotos.js';

export interface OpcionesCicloFotos {
  /** Cada cuánto se mira si la base ya está conectada al arrancar. */
  sondeoMs: number;
  /** Cuántas veces se mira, como máximo, antes de rendirse. */
  sondeosMaximos: number;
  /** Espera entre reintentos si la recuperación falla. */
  esperaReintentoMs: number;
  /** Reintentos de la recuperación. */
  intentos: number;
  /** Cuánto se espera, al cerrar, a que termine el recorte en curso. */
  esperaCierreMs: number;
}

export const OPCIONES_CICLO_FOTOS: OpcionesCicloFotos = {
  sondeoMs: 200,
  // La conexión se reintenta durante unos 15 s (ConexionBaseDatosServicio); aquí se espera hasta 5 min.
  sondeosMaximos: 1500,
  esperaReintentoMs: 5_000,
  intentos: 5,
  esperaCierreMs: 10_000,
};

/**
 * Ciclo de vida del recorte de fotos en segundo plano (D-64), sin
 * dependencias nuevas:
 *
 * - **Al arrancar**: las importaciones que quedaron en `PROCESANDO` (el
 *   servidor se reinició a mitad de un recorte) pasan a `FALLIDA`. La
 *   conexión con la base se abre en segundo plano, así que primero se espera a
 *   que esté lista (`baseLista`); un error nunca interrumpe el arranque.
 * - **Al cerrar**: no se empiezan trabajos nuevos y se espera un poco al que
 *   está en curso; si no termina, queda en `PROCESANDO` y el próximo arranque
 *   lo marca `FALLIDA`.
 */
export class CicloFotosImportacion
  implements OnApplicationBootstrap, BeforeApplicationShutdown
{
  private readonly registro = new Logger('Importacion');
  private temporizador: ReturnType<typeof setTimeout> | null = null;
  private cerrando = false;

  constructor(
    private readonly procesador: ProcesadorFotosImportacion,
    private readonly baseLista: () => boolean,
    private readonly opciones: OpcionesCicloFotos = OPCIONES_CICLO_FOTOS,
  ) {}

  onApplicationBootstrap(): void {
    this.esperarBase(1);
  }

  async beforeApplicationShutdown(): Promise<void> {
    this.cerrando = true;
    this.cancelarTemporizador();
    this.procesador.detener();
    let espera: ReturnType<typeof setTimeout> | undefined;
    await Promise.race([
      this.procesador.esperarInactivo(),
      new Promise<void>((resolver) => {
        espera = setTimeout(resolver, this.opciones.esperaCierreMs);
        espera.unref();
      }),
    ]);
    clearTimeout(espera);
  }

  private cancelarTemporizador(): void {
    if (this.temporizador !== null) {
      clearTimeout(this.temporizador);
      this.temporizador = null;
    }
  }

  private despues(esperaMs: number, accion: () => void): void {
    this.temporizador = setTimeout(() => {
      this.temporizador = null;
      if (!this.cerrando) {
        accion();
      }
    }, esperaMs);
    // El temporizador no debe impedir que el proceso termine.
    this.temporizador.unref();
  }

  private esperarBase(sondeo: number): void {
    if (this.cerrando) {
      return;
    }
    if (this.baseLista()) {
      void this.recuperar(1);
      return;
    }
    if (sondeo < this.opciones.sondeosMaximos) {
      this.despues(this.opciones.sondeoMs, () => {
        this.esperarBase(sondeo + 1);
      });
    }
  }

  private async recuperar(intento: number): Promise<void> {
    try {
      const cambiadas = await this.procesador.recuperarInterrumpidas();
      if (cambiadas > 0) {
        this.registro.warn(
          `Recorte de fotos: ${cambiadas} importaciones interrumpidas pasaron a FALLIDA.`,
        );
      }
    } catch (error) {
      if (intento < this.opciones.intentos && !this.cerrando) {
        this.despues(this.opciones.esperaReintentoMs, () => {
          void this.recuperar(intento + 1);
        });
        return;
      }
      // Solo el tipo del error: nunca su mensaje ni datos.
      this.registro.warn(
        `No se pudieron recuperar los recortes de fotos interrumpidos (${error instanceof Error ? error.name : 'error'}).`,
      );
    }
  }
}
