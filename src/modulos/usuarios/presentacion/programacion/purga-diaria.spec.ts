import type { PurgarDatosVencidosCasoUso } from '../../aplicacion/casos-uso/purgar-datos-vencidos.caso-uso.js';
import { PurgaDiaria } from './purga-diaria.js';

describe('D-68: PurgaDiaria', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('purga al minuto de arrancar y luego cada 24 horas; se detiene al cerrar', async () => {
    vi.useFakeTimers();
    const ejecutar = vi.fn<PurgarDatosVencidosCasoUso['ejecutar']>(() =>
      Promise.resolve({
        cuentasSinVerificar: 0,
        sesiones: 1,
        codigos: 2,
        correosIntentados: 3,
      }),
    );
    const purga = new PurgaDiaria({
      ejecutar,
    } as unknown as PurgarDatosVencidosCasoUso);

    purga.onApplicationBootstrap();
    await vi.advanceTimersByTimeAsync(59_000);
    expect(ejecutar).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(ejecutar).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(24 * 60 * 60 * 1000);
    expect(ejecutar).toHaveBeenCalledTimes(2);

    purga.onApplicationShutdown();
    await vi.advanceTimersByTimeAsync(48 * 60 * 60 * 1000);
    expect(ejecutar).toHaveBeenCalledTimes(2);
  });

  it('un fallo no rompe el proceso', async () => {
    const purga = new PurgaDiaria({
      ejecutar: () => Promise.reject(new Error('base caída')),
    } as unknown as PurgarDatosVencidosCasoUso);

    await expect(purga.ejecutar()).resolves.toBeUndefined();
  });
});
