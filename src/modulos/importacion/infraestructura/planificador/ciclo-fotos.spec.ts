import { Logger } from '@nestjs/common';
import type { ProcesadorFotosImportacion } from '../../aplicacion/procesador-fotos.js';
import { CicloFotosImportacion, type OpcionesCicloFotos } from './ciclo-fotos.js';

const OPCIONES: OpcionesCicloFotos = {
  sondeoMs: 100,
  sondeosMaximos: 5,
  esperaReintentoMs: 1000,
  intentos: 3,
  esperaCierreMs: 500,
};

/** Procesador falso con solo lo que usa el ciclo de vida. */
function procesadorFalso(recuperar: () => Promise<number>) {
  const falso = {
    recuperaciones: 0,
    detenido: false,
    inactivo: Promise.resolve() as Promise<void>,
    recuperarInterrumpidas: () => {
      falso.recuperaciones++;
      return recuperar();
    },
    detener: () => {
      falso.detenido = true;
    },
    esperarInactivo: () => falso.inactivo,
  };
  return falso;
}

describe('D-64: ciclo de vida del recorte de fotos (arranque y cierre)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('al arrancar espera a que la base esté conectada y entonces recupera los recortes interrumpidos una vez', async () => {
    const procesador = procesadorFalso(() => Promise.resolve(2));
    let lista = false;
    const ciclo = new CicloFotosImportacion(
      procesador as unknown as ProcesadorFotosImportacion,
      () => lista,
      OPCIONES,
    );

    ciclo.onApplicationBootstrap();
    await vi.advanceTimersByTimeAsync(250);
    expect(procesador.recuperaciones).toBe(0);
    lista = true;
    await vi.advanceTimersByTimeAsync(100);
    expect(procesador.recuperaciones).toBe(1);
    await vi.advanceTimersByTimeAsync(5000);
    expect(procesador.recuperaciones).toBe(1);
    expect(Logger.prototype.warn).toHaveBeenCalledWith(
      'Recorte de fotos: 2 importaciones interrumpidas pasaron a FALLIDA.',
    );
  });

  it('si la recuperación falla, reintenta unas veces y nunca lanza; sin base, se rinde sin intentarlo', async () => {
    const procesador = procesadorFalso(() => Promise.reject(new TypeError('sin conexión')));
    const ciclo = new CicloFotosImportacion(
      procesador as unknown as ProcesadorFotosImportacion,
      () => true,
      OPCIONES,
    );
    ciclo.onApplicationBootstrap();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(procesador.recuperaciones).toBe(3);
    expect(Logger.prototype.warn).toHaveBeenCalledWith(
      'No se pudieron recuperar los recortes de fotos interrumpidos (TypeError).',
    );

    const sinBase = procesadorFalso(() => Promise.resolve(0));
    new CicloFotosImportacion(
      sinBase as unknown as ProcesadorFotosImportacion,
      () => false,
      OPCIONES,
    ).onApplicationBootstrap();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(sinBase.recuperaciones).toBe(0);
  });

  it('al cerrar detiene la cola y espera al trabajo en curso, como mucho el tiempo configurado', async () => {
    const procesador = procesadorFalso(() => Promise.resolve(0));
    procesador.inactivo = new Promise(() => undefined); // un trabajo que no termina
    const ciclo = new CicloFotosImportacion(
      procesador as unknown as ProcesadorFotosImportacion,
      () => false,
      OPCIONES,
    );
    ciclo.onApplicationBootstrap();

    const cierre = ciclo.beforeApplicationShutdown();
    expect(procesador.detenido).toBe(true);
    await vi.advanceTimersByTimeAsync(500);
    await expect(cierre).resolves.toBeUndefined();
    // Cerrado, ya no sondea la base.
    await vi.advanceTimersByTimeAsync(5000);
    expect(procesador.recuperaciones).toBe(0);
  });
});
