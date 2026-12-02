import { RegistroActividad } from '../../dominio/registro-actividad.js';
import { MantenerBitacoraCasoUso } from './mantener-bitacora.caso-uso.js';
import { RegistroActividadRepositorioEnMemoria } from './dobles.prueba-spec.js';

const ID_1 = '00000000-0000-4000-8000-000000000001';
const ID_2 = '00000000-0000-4000-8000-000000000002';
const ID_3 = '00000000-0000-4000-8000-000000000003';
const AHORA = new Date('2026-12-01T12:00:00.000Z');
const DIA = 24 * 60 * 60 * 1000;

function registro(
  id: string,
  accion: 'SESION_FALLIDA' | 'SESION_INICIADA' | 'CODIGO_CORREO_ENVIADO',
  fecha: Date,
  detalle: Record<string, string>,
): RegistroActividad {
  return RegistroActividad.reconstituir({
    id,
    fecha,
    accion,
    idUsuario: null,
    entidad: accion === 'CODIGO_CORREO_ENVIADO' ? 'USUARIO' : 'SESION',
    idEntidad: null,
    detalle,
  });
}

describe('MantenerBitacoraCasoUso (D-67, D-68)', () => {
  it('D-67: anonimiza el correo normalizado en el detalle y no toca otros correos', async () => {
    const repo = new RegistroActividadRepositorioEnMemoria();
    repo.registros.push(
      registro(ID_1, 'SESION_FALLIDA', AHORA, { correo: 'ana@correo.com' }),
      registro(ID_2, 'SESION_FALLIDA', AHORA, { correo: 'otra@correo.com' }),
    );
    const caso = new MantenerBitacoraCasoUso(repo);

    const cambiados = await caso.anonimizarCorreo(
      '  Ana@Correo.com ',
      'eliminada-x@eliminada.invalid',
    );

    expect(cambiados).toBe(1);
    expect(repo.registros.map((r) => r.detalle.correo)).toEqual([
      'eliminada-x@eliminada.invalid',
      'otra@correo.com',
    ]);
  });

  it('D-67: un correo vacío no cambia nada', async () => {
    const repo = new RegistroActividadRepositorioEnMemoria();
    repo.registros.push(registro(ID_1, 'SESION_FALLIDA', AHORA, { correo: '' }));
    await expect(
      new MantenerBitacoraCasoUso(repo).anonimizarCorreo('  ', 'x'),
    ).resolves.toBe(0);
  });

  it('D-68: purga solo los registros con correo intentado anteriores al límite', async () => {
    const repo = new RegistroActividadRepositorioEnMemoria();
    const viejo = new Date(AHORA.getTime() - 91 * DIA);
    repo.registros.push(
      registro(ID_1, 'SESION_FALLIDA', viejo, { correo: 'a@b.com' }),
      registro(ID_2, 'SESION_INICIADA', viejo, {}),
      registro(ID_3, 'CODIGO_CORREO_ENVIADO', AHORA, { correo: 'a@b.com' }),
    );

    const borrados = await new MantenerBitacoraCasoUso(
      repo,
    ).purgarCorreosIntentados(new Date(AHORA.getTime() - 90 * DIA));

    expect(borrados).toBe(1);
    expect(repo.registros.map((r) => r.id)).toEqual([ID_2, ID_3]);
  });
});
