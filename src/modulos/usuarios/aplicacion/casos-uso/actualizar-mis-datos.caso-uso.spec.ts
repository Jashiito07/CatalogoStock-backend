import { ActualizarMisDatosCasoUso } from './actualizar-mis-datos.caso-uso.js';
import {
  AuditoriaFalsa,
  crearCliente,
  INICIO,
  RelojFalso,
  UnidadDeTrabajoFalsa,
  UsuarioRepositorioEnMemoria,
} from './dobles.prueba-spec.js';

const ID = '00000000-0000-4000-8000-0000000000c1';
const DESPUES = new Date(INICIO.getTime() + 60_000);

async function preparar() {
  const usuarios = new UsuarioRepositorioEnMemoria();
  const unidad = new UnidadDeTrabajoFalsa();
  const auditoria = new AuditoriaFalsa(unidad);
  await usuarios.crear(crearCliente(ID, 'maria@ejemplo.test'));
  const caso = new ActualizarMisDatosCasoUso(
    usuarios,
    new RelojFalso(DESPUES),
    unidad,
    auditoria,
  );
  return { usuarios, auditoria, caso };
}

describe('D-71: ActualizarMisDatosCasoUso (el Cliente edita nombre y celular)', () => {
  it('guarda nombre y celular normalizados y registra USUARIO_ACTUALIZADO solo con los nombres de los campos', async () => {
    const { usuarios, auditoria, caso } = await preparar();

    const publico = await caso.ejecutar({
      idUsuario: ID,
      nombre: '  Ana Pérez ',
      telefono: '098 765 4321',
    });

    expect(publico).toMatchObject({
      nombre: 'Ana Pérez',
      telefono: '+593987654321',
      correo: 'maria@ejemplo.test',
    });
    expect(usuarios.usuarios[0].actualizadoEn).toEqual(DESPUES);
    expect(auditoria.registradas).toEqual([
      {
        actividad: {
          accion: 'USUARIO_ACTUALIZADO',
          idUsuario: ID,
          entidad: 'USUARIO',
          idEntidad: ID,
          detalle: { campos: ['nombre', 'telefono'] },
        },
        enTransaccion: true,
        sinInterrumpir: false,
      },
    ]);
    expect(JSON.stringify(auditoria.registradas)).not.toContain('Ana');
  });

  it('solo el nombre: el celular no cambia y la bitácora lo dice', async () => {
    const { auditoria, caso } = await preparar();

    const publico = await caso.ejecutar({ idUsuario: ID, nombre: 'Ana' });

    expect(publico.telefono).toBe('+593991234567');
    expect(auditoria.registradas[0].actividad.detalle).toEqual({
      campos: ['nombre'],
    });
  });

  it('sin cambios reales no escribe ni registra nada', async () => {
    const { auditoria, caso } = await preparar();

    await caso.ejecutar({
      idUsuario: ID,
      nombre: 'Cliente de Prueba',
      telefono: '0991234567',
    });

    expect(auditoria.registradas).toHaveLength(0);
  });

  it('lista todos los campos inválidos juntos y no cambia nada', async () => {
    const { usuarios, caso } = await preparar();

    await expect(
      caso.ejecutar({ idUsuario: ID, nombre: 'A', telefono: '052123456' }),
    ).rejects.toMatchObject({
      codigo: 'DATOS_INVALIDOS',
      detalles: { errores: [{ campo: 'nombre' }, { campo: 'telefono' }] },
    });
    expect(usuarios.usuarios[0].nombre.valor).toBe('Cliente de Prueba');
  });

  it('sin nombre ni celular → DATOS_INVALIDOS', async () => {
    const { caso } = await preparar();

    await expect(caso.ejecutar({ idUsuario: ID })).rejects.toMatchObject({
      codigo: 'DATOS_INVALIDOS',
    });
  });
});
