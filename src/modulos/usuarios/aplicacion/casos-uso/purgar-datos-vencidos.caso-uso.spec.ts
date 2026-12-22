import { Sesion } from '../../dominio/sesion.js';
import { EliminadorCuenta } from '../eliminador-cuenta.js';
import { LimpiadoresCuenta } from '../limpiadores-cuenta.js';
import {
  AuditoriaFalsa,
  CodigoRecuperacionRepositorioEnMemoria,
  conCorreoVerificado,
  crearCliente,
  GeneradorHashFalso,
  GeneradorTokenFalso,
  INICIO,
  MantenimientoBitacoraFalso,
  RelojFalso,
  SesionRepositorioEnMemoria,
  UnidadDeTrabajoFalsa,
  UsuarioRepositorioEnMemoria,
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

function preparar(diasDespues: number) {
  const reloj = new RelojFalso(new Date(INICIO.getTime() + diasDespues * DIA));
  const sesiones = new SesionRepositorioEnMemoria();
  const codigos = new CodigoRecuperacionRepositorioEnMemoria();
  const usuarios = new UsuarioRepositorioEnMemoria();
  const unidad = new UnidadDeTrabajoFalsa();
  const auditoria = new AuditoriaFalsa(unidad);
  const bitacora = new MantenimientoBitacoraFalso(unidad);
  const eliminador = new EliminadorCuenta(
    usuarios,
    sesiones,
    codigos,
    new GeneradorHashFalso(),
    new GeneradorTokenFalso(),
    reloj,
    unidad,
    auditoria,
    bitacora,
    new LimpiadoresCuenta(),
  );
  const caso = new PurgarDatosVencidosCasoUso(
    sesiones,
    codigos,
    bitacora,
    reloj,
    usuarios,
    eliminador,
  );
  return { caso, sesiones, usuarios, auditoria, bitacora };
}

describe('D-68 / S-12: PurgarDatosVencidosCasoUso', () => {
  it('borra sesiones vencidas o revocadas hace más de 30 días y purga la bitácora a 90 días', async () => {
    const { caso, sesiones, bitacora } = preparar(60);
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

    const resultado = await caso.ejecutar();

    expect(resultado).toEqual({
      cuentasSinVerificar: 0,
      sesiones: 2,
      codigos: 0,
      correosIntentados: 2,
    });
    expect(sesiones.sesiones.map((s) => s.id)).toEqual(['reciente', 'vigente']);
    expect(bitacora.purgas).toEqual([new Date(INICIO.getTime() - 30 * DIA)]);
  });
});

describe('D-73: cuentas que no verificaron el correo en 30 días', () => {
  const SIN_VERIFICAR = '00000000-0000-4000-8000-0000000000c1';
  const VERIFICADA = '00000000-0000-4000-8000-0000000000c2';

  it('a los 30 días elimina (anonimiza) solo la cuenta sin verificar, con via VENCIMIENTO', async () => {
    const { caso, usuarios, auditoria } = preparar(30);
    await usuarios.crear(crearCliente(SIN_VERIFICAR, 'sin@ejemplo.test'));
    await usuarios.crear(
      conCorreoVerificado(crearCliente(VERIFICADA, 'con@ejemplo.test')),
    );

    const resultado = await caso.ejecutar();

    expect(resultado.cuentasSinVerificar).toBe(1);
    const sin = usuarios.usuarios.find((u) => u.id === SIN_VERIFICAR)!;
    const con = usuarios.usuarios.find((u) => u.id === VERIFICADA)!;
    expect(sin.estaEliminada()).toBe(true);
    expect(sin.correo.valor).toBe(`eliminada-${SIN_VERIFICAR}@eliminada.invalid`);
    expect(con.estaEliminada()).toBe(false);
    expect(auditoria.registradas).toEqual([
      expect.objectContaining({
        actividad: expect.objectContaining({
          accion: 'CUENTA_ELIMINADA',
          detalle: { idUsuario: SIN_VERIFICAR, via: 'VENCIMIENTO' },
        }),
      }),
    ]);
  });

  it('un día antes del plazo no elimina nada', async () => {
    const { caso, usuarios } = preparar(29);
    await usuarios.crear(crearCliente(SIN_VERIFICAR, 'sin@ejemplo.test'));

    expect((await caso.ejecutar()).cuentasSinVerificar).toBe(0);
    expect(usuarios.usuarios[0].estaEliminada()).toBe(false);
  });
});
