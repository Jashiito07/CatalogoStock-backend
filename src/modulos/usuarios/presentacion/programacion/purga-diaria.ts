import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { PurgarDatosVencidosCasoUso } from '../../aplicacion/casos-uso/purgar-datos-vencidos.caso-uso.js';

/** La primera purga espera un minuto, para no competir con el arranque. */
const ESPERA_INICIAL_MS = 60_000;
const UN_DIA_MS = 24 * 60 * 60 * 1000;

/**
 * Ejecuta la purga de retención una vez al día (D-68, S-12) sin dependencias
 * nuevas: un temporizador del proceso, que no impide cerrarlo (`unref`).
 * Un fallo se avisa en el log técnico, sin datos personales, y se reintenta
 * al día siguiente.
 */
@Injectable()
export class PurgaDiaria implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger('PurgaDiaria');
  private temporizador: NodeJS.Timeout | undefined;

  constructor(
    @Inject(PurgarDatosVencidosCasoUso)
    private readonly purgar: PurgarDatosVencidosCasoUso,
  ) {}

  onApplicationBootstrap(): void {
    this.programar(ESPERA_INICIAL_MS);
  }

  onApplicationShutdown(): void {
    clearTimeout(this.temporizador);
    this.temporizador = undefined;
  }

  /** Ejecuta una purga ahora. Público para las pruebas. */
  async ejecutar(): Promise<void> {
    try {
      const r = await this.purgar.ejecutar();
      this.logger.log(
        `Purga de retención: ${r.cuentasSinVerificar} cuentas sin verificar eliminadas, ${r.sesiones} sesiones, ${r.codigos} códigos y ${r.correosIntentados} registros con correo intentado.`,
      );
    } catch (error) {
      const clase = error instanceof Error ? error.name : typeof error;
      this.logger.warn(`La purga de retención falló (${clase}).`);
    }
  }

  private programar(esperaMs: number): void {
    this.temporizador = setTimeout(() => {
      void this.ejecutar().finally(() => {
        if (this.temporizador !== undefined) {
          this.programar(UN_DIA_MS);
        }
      });
    }, esperaMs);
    this.temporizador.unref();
  }
}
