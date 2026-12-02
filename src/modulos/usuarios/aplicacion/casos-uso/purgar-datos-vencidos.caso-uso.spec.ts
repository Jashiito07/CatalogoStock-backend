import { Sesion } from '../../dominio/sesion.js';
import {
  CodigoRecuperacionRepositorioEnMemoria,
  INICIO,
  MantenimientoBitacoraFalso,
  RelojFalso,
  SesionRepositorioEnMemoria,
} from './dobles.prueba-spec.js';
import { PurgarDatosVencidosCasoUso } from './purgar-datos-vencidos.caso-uso.js';

const DIA = 24 * 60 * 60 * 1000;

function sesion(id: string, creada: Date, revocada: Date | null): Sesion {
  return Sesion.reconstituir({
    id,
    idUsuario: 'u1',
    familia: `f-${id}`,
    canal: 'APP',
    hashToken: `h-${id}`,
    creadaEn: creada,
    venceEn: new Date(creada.getTime() + 7 * DIA),
    revocadaEn: revocada,
    motivoRevocacion: revocada === null ? null : 'CERRADA',
  });
}

describe('D-68 / S-12: PurgarDatosVencidosCasoUso', () => {
  it('borra sesiones vencidas o revocadas hace más de 30 días y purga la bitácora a 90 días', async () => {
    const reloj = new RelojFalso(new Date(INICIO.getTime() + 60 * DIA));
    const sesiones = new SesionRepositorioEnMemoria();
    sesiones.sesiones.push(
      // Vencida hace 53 días: se borra.
      sesion('vieja', INICIO, null),
      // Revocada hace 40 días: se borra.
      sesion('revocada', new Date(INICIO.getTime() + 15 * DIA), new Date(INICIO.getTime() + 20 * DIA)),
      // Vencida hace 25 días: se conserva.
      sesion('reciente', new Date(INICIO.getTime() + 28 * DIA), null),
      // Vigente: se conserva.
      sesion('vigente', new Date(INICIO.getTime() + 59 * DIA), null),
    );
    const codigos = new CodigoRecuperacionRepositorioEnMemoria();
    const bitacora = new MantenimientoBitacoraFalso();

    const resultado = await new PurgarDatosVencidosCasoUso(
      sesiones,
      codigos,
      bitacora,
      reloj,
    ).ejecutar();

    expect(resultado).toEqual({ sesiones: 2, codigos: 0, correosIntentados: 2 });
    expect(sesiones.sesiones.map((s) => s.id)).toEqual(['reciente', 'vigente']);
    expect(bitacora.purgas).toEqual([new Date(INICIO.getTime() - 30 * DIA)]);
  });
});
