import { Sesion } from '../../dominio/sesion.js';
import { TokenGoogleInvalidoError } from '../../dominio/errores-google.js';
import type {
  IdentidadGoogle,
  VerificadorGoogle,
} from '../puertos/verificador-google.puerto.js';
import {
  AuditoriaFalsa,
  AVISO_VIGENTE,
  CONFIGURACION,
  conCorreoVerificado,
  conGoogleSinClave,
  crearCliente,
  crearVendedor,
  desactivar,
  EmisorTokenAccesoFalso,
  FuenteAvisoFalsa,
  GeneradorHashFalso,
  generadorIdSecuencial,
  GeneradorTokenFalso,
  RelojFalso,
  SesionRepositorioEnMemoria,
  UnidadDeTrabajoFalsa,
  UsuarioRepositorioEnMemoria,
} from './dobles.prueba-spec.js';
import { IngresarConGoogleCasoUso } from './ingresar-con-google.caso-uso.js';

const IDENTIDAD: IdentidadGoogle = {
  sub: 'google-sub-123',
  correo: 'Ana.Google@Gmail.com',
  correoVerificado: true,
  nombre: 'Ana Google',
};

const DATOS_REGISTRO = {
  telefono: '0991234567',
  fechaNacimiento: '1995-04-10',
  declaraMayorEdad: true,
  aceptaPrivacidad: true,
  versionPrivacidad: AVISO_VIGENTE.version,
};

class VerificadorFalso implements VerificadorGoogle {
  recibido: string | undefined;
  constructor(
    public identidad: IdentidadGoogle = IDENTIDAD,
    public error: Error | undefined = undefined,
  ) {}

  verificar(idToken: string): Promise<IdentidadGoogle> {
    this.recibido = idToken;
    return this.error
      ? Promise.reject(this.error)
      : Promise.resolve(this.identidad);
  }
}

function preparar(verificador = new VerificadorFalso()) {
  const usuarios = new UsuarioRepositorioEnMemoria();
  const sesiones = new SesionRepositorioEnMemoria();
  const unidad = new UnidadDeTrabajoFalsa();
  const auditoria = new AuditoriaFalsa(unidad);
  const caso = new IngresarConGoogleCasoUso(
    verificador,
    usuarios,
    sesiones,
    new FuenteAvisoFalsa(),
    new GeneradorHashFalso(),
    new EmisorTokenAccesoFalso(),
    new GeneradorTokenFalso(),
    generadorIdSecuencial(),
    new RelojFalso(),
    CONFIGURACION,
    unidad,
    auditoria,
  );
  return { caso, usuarios, sesiones, auditoria, verificador };
}

describe('D-83: IngresarConGoogleCasoUso', () => {
  it('un token inválido se rechaza sin crear nada', async () => {
    const { caso, usuarios, sesiones } = preparar(
      new VerificadorFalso(IDENTIDAD, new TokenGoogleInvalidoError()),
    );
    await expect(caso.ejecutar({ idToken: 'malo' })).rejects.toMatchObject({
      codigo: 'TOKEN_GOOGLE_INVALIDO',
    });
    expect(usuarios.usuarios).toHaveLength(0);
    expect(sesiones.sesiones).toHaveLength(0);
  });

  it('si Google no confirma el correo → CORREO_GOOGLE_NO_VERIFICADO', async () => {
    const { caso } = preparar(
      new VerificadorFalso({ ...IDENTIDAD, correoVerificado: false }),
    );
    await expect(caso.ejecutar({ idToken: 't' })).rejects.toMatchObject({
      codigo: 'CORREO_GOOGLE_NO_VERIFICADO',
    });
  });

  it('cuenta nueva sin datos → REGISTRO_INCOMPLETO con el nombre y el correo de Google, sin crear nada', async () => {
    const { caso, usuarios } = preparar();
    await expect(caso.ejecutar({ idToken: 't' })).rejects.toMatchObject({
      codigo: 'REGISTRO_INCOMPLETO',
      detalles: { nombre: 'Ana Google', correo: 'ana.google@gmail.com' },
    });
    expect(usuarios.usuarios).toHaveLength(0);
  });

  it('cuenta nueva con datos: crea el Cliente con el correo verificado, google_sub y la declaración, y abre la sesión', async () => {
    const { caso, usuarios, sesiones, auditoria, verificador } = preparar();

    const resultado = await caso.ejecutar({
      idToken: 'token-google',
      ...DATOS_REGISTRO,
    });

    expect(verificador.recibido).toBe('token-google');
    expect(resultado.creada).toBe(true);
    const [cliente] = usuarios.usuarios;
    expect(cliente?.rol).toBe('CLIENTE');
    expect(cliente?.correo.valor).toBe('ana.google@gmail.com');
    expect(cliente?.nombre.valor).toBe('Ana Google');
    expect(cliente?.googleSub).toBe('google-sub-123');
    expect(cliente?.tieneCorreoVerificado()).toBe(true);
    expect(cliente?.limiteVerificacionCorreo).toBeNull();
    expect(cliente?.mayoriaEdadDeclaradaEn).toBeInstanceOf(Date);
    // La clave es aleatoria: nunca la del token ni un valor vacío.
    expect(cliente?.hashClave).toMatch(/^hash:/);
    expect(sesiones.sesiones).toHaveLength(1);
    expect(resultado.sesion.usuario.correoVerificadoEn).toBeInstanceOf(Date);
    expect(resultado.sesion.usuario.registradoConGoogle).toBe(true);
    expect(
      auditoria.registradas.map((r) => [
        r.actividad.accion,
        r.actividad.detalle,
      ]),
    ).toEqual([
      ['USUARIO_REGISTRADO', { rol: 'CLIENTE', metodo: 'GOOGLE' }],
      ['SESION_INICIADA', { rol: 'CLIENTE', canal: 'APP', metodo: 'GOOGLE' }],
    ]);
    expect(auditoria.registradas.every((r) => r.enTransaccion)).toBe(true);
  });

  it('cuenta nueva: los datos inválidos salen juntos y no se crea nada', async () => {
    const { caso, usuarios } = preparar();
    await expect(
      caso.ejecutar({
        idToken: 't',
        ...DATOS_REGISTRO,
        telefono: '022345678',
        fechaNacimiento: '2015-01-01',
        declaraMayorEdad: false,
      }),
    ).rejects.toMatchObject({ codigo: 'DATOS_INVALIDOS' });
    expect(usuarios.usuarios).toHaveLength(0);
  });

  it('cuenta nueva sin aceptar el aviso → PRIVACIDAD_NO_ACEPTADA', async () => {
    const { caso } = preparar();
    await expect(
      caso.ejecutar({
        idToken: 't',
        ...DATOS_REGISTRO,
        aceptaPrivacidad: false,
      }),
    ).rejects.toMatchObject({ codigo: 'PRIVACIDAD_NO_ACEPTADA' });
  });

  it('D-183: con clave propia y correo verificado pide la clave y no abre sesión ni cambia nada', async () => {
    const { caso, usuarios, sesiones } = preparar();
    const ana = conCorreoVerificado(crearCliente('id-ana', 'ana.google@gmail.com'));
    usuarios.usuarios.push(ana);

    await expect(caso.ejecutar({ idToken: 't' })).rejects.toMatchObject({
      codigo: 'CUENTA_CON_CLAVE_PROPIA',
      detalles: { correo: 'ana.google@gmail.com' },
    });

    expect(sesiones.sesiones).toHaveLength(0);
    expect(usuarios.usuarios).toEqual([ana]);
  });

  it('BE-04: con clave propia y correo sin verificar anula esa clave, cierra sus sesiones y entra con Google', async () => {
    const { caso, usuarios, sesiones } = preparar();
    const ajena = crearCliente('id-ana', 'ana.google@gmail.com');
    usuarios.usuarios.push(ajena);
    await sesiones.crear(
      Sesion.iniciar({
        id: 'sesion-ajena',
        idUsuario: 'id-ana',
        familia: 'familia-ajena',
        canal: 'APP',
        hashToken: 'hash-ajeno',
        ahora: new RelojFalso().ahora(),
        vidaDias: 7,
      }),
    );

    const resultado = await caso.ejecutar({ idToken: 't' });

    expect(resultado.creada).toBe(false);
    expect(resultado.sesion.usuario.registradoConGoogle).toBe(true);
    const cuenta = usuarios.usuarios[0];
    expect(cuenta?.hashClave).not.toBe(ajena.hashClave);
    expect(cuenta?.clavePropia).toBe(false);
    expect(cuenta?.googleSub).toBe('google-sub-123');
    expect(cuenta?.tieneCorreoVerificado()).toBe(true);
    const vigentes = sesiones.vigentes(new RelojFalso().ahora());
    expect(vigentes).toHaveLength(1);
    expect(vigentes[0]?.familia).not.toBe('familia-ajena');
    // La siguiente vez entra igual, sin pedir ninguna clave.
    await expect(caso.ejecutar({ idToken: 't' })).resolves.toMatchObject({ creada: false });
  });

  it('D-183: nació con Google y cambió su clave → desde entonces se la pide', async () => {
    const { caso, usuarios } = preparar();
    usuarios.usuarios.push(conGoogleSinClave('id-ana', 'ana.google@gmail.com', 'google-sub-123'));
    await caso.ejecutar({ idToken: 't' });
    await usuarios.actualizarClave('id-ana', 'hash:nueva', new Date());
    await expect(caso.ejecutar({ idToken: 't' })).rejects.toMatchObject({
      codigo: 'CUENTA_CON_CLAVE_PROPIA',
    });
  });

  it('sin clave propia ingresa con Google, aunque su correo de Google cambie', async () => {
    const { caso, usuarios } = preparar();
    usuarios.usuarios.push(conGoogleSinClave('id-ana', 'otro@correo.com', 'google-sub-123'));

    const resultado = await caso.ejecutar({ idToken: 't' });
    expect(resultado.sesion.usuario.id).toBe('id-ana');
  });

  it('la cuenta del Vendedor no ingresa a la app con Google', async () => {
    const { caso, usuarios, sesiones } = preparar();
    usuarios.usuarios.push(crearVendedor('id-v', 'ana.google@gmail.com'));
    await expect(caso.ejecutar({ idToken: 't' })).rejects.toMatchObject({
      codigo: 'NO_AUTORIZADO',
    });
    expect(sesiones.sesiones).toHaveLength(0);
  });

  it('una cuenta desactivada → CUENTA_DESACTIVADA', async () => {
    const { caso, usuarios } = preparar();
    usuarios.usuarios.push(
      desactivar(crearCliente('id-ana', 'ana.google@gmail.com')),
    );
    await expect(caso.ejecutar({ idToken: 't' })).rejects.toMatchObject({
      codigo: 'CUENTA_DESACTIVADA',
    });
  });
});
