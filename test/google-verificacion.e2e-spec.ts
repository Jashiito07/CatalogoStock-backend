import request from 'supertest';
import { CrearVendedorCasoUso } from '../src/modulos/usuarios/index.js';
import { type AppPruebas, crearAppPruebas } from './preparacion/app-pruebas.js';

/**
 * e2e del contrato google-y-verificacion (D-83, D-84, D-85) contra
 * `catalogostock_e2e_pruebas` (D-23). Google nunca se llama: los tokens los emite
 * el doble `GoogleFalso`. Datos ficticios.
 */

const VERSION_AVISO = '2026-12-5';
const CLAVE = 'Catalogo2026';
const CORREO = 'ana.google@ejemplo.test';

const REGISTRO = {
  nombre: 'Ana Correo',
  correo: CORREO,
  telefono: '0991234567',
  clave: CLAVE,
  fechaNacimiento: '1990-05-10',
  declaraMayorEdad: true,
  aceptaPrivacidad: true,
  versionPrivacidad: VERSION_AVISO,
};

const DATOS_GOOGLE = {
  telefono: '0997654321',
  fechaNacimiento: '1995-04-10',
  declaraMayorEdad: true,
  aceptaPrivacidad: true,
  versionPrivacidad: VERSION_AVISO,
};

interface CuerpoSesion {
  tokenAcceso: string;
  usuario: {
    id: string;
    correoVerificadoEn: string | null;
    mayoriaEdadDeclaradaEn?: string | null;
  };
}

describe('Google, correo verificado y mayoría de edad (e2e): D-83, D-84, D-85', () => {
  let contexto: AppPruebas;
  const http = () => request(contexto.app.getHttpServer());
  const google = (cuerpo: object) =>
    http().post('/api/v1/autenticacion/google').send(cuerpo);
  const tokenDe = (correo = CORREO, verificado = true) =>
    contexto.google.emitir({
      sub: `sub-${correo}`,
      correo,
      correoVerificado: verificado,
      nombre: 'Ana Google',
    });

  async function sesionSinVerificar(): Promise<CuerpoSesion> {
    await http().post('/api/v1/usuarios/registro').send(REGISTRO).expect(201);
    return (
      await http()
        .post('/api/v1/autenticacion/ingreso/cliente')
        .send({ correo: CORREO, clave: CLAVE })
        .expect(200)
    ).body as CuerpoSesion;
  }

  beforeAll(async () => {
    contexto = await crearAppPruebas();
  });

  beforeEach(async () => {
    await contexto.limpiar();
  });

  afterAll(async () => {
    await contexto?.cerrar();
  });

  describe('D-85: declaración de mayoría de edad en el registro', () => {
    it('sin declaraMayorEdad → 400 en ese campo y no se crea la cuenta', async () => {
      const { declaraMayorEdad: _omitida, ...sinDeclaracion } = REGISTRO;
      const respuesta = await http()
        .post('/api/v1/usuarios/registro')
        .send(sinDeclaracion)
        .expect(400);
      expect(respuesta.body.detalles.errores).toContainEqual({
        campo: 'declaraMayorEdad',
        errores: [
          'Confirma que eres mayor de 18 años y que tus datos son verdaderos.',
        ],
      });
      const [{ total }] = await contexto.fuente.query<{ total: string }[]>(
        'SELECT count(*) AS total FROM usuarios',
      );
      expect(Number(total)).toBe(0);
    });

    it('GET /usuarios entrega al Vendedor la fecha de nacimiento y la declaración para ver la edad', async () => {
      await contexto.app.get(CrearVendedorCasoUso).ejecutar({
        correo: 'vendedor.edad@ejemplo.test',
        nombre: 'Vendedor Edad',
        telefono: '0991112233',
        clave: 'Vendedor2026',
      });
      await http().post('/api/v1/usuarios/registro').send(REGISTRO).expect(201);
      const { tokenAcceso } = (
        await http()
          .post('/api/v1/autenticacion/ingreso/vendedor')
          .send({ correo: 'vendedor.edad@ejemplo.test', clave: 'Vendedor2026' })
          .expect(200)
      ).body as CuerpoSesion;

      const respuesta = await http()
        .get('/api/v1/usuarios')
        .set('Authorization', `Bearer ${tokenAcceso}`)
        .expect(200);
      const [cliente] = respuesta.body.elementos as {
        fechaNacimiento: string | null;
        mayoriaEdadDeclaradaEn: string | null;
      }[];
      expect(cliente?.fechaNacimiento).toBe('1990-05-10');
      expect(Date.parse(cliente?.mayoriaEdadDeclaradaEn ?? '')).not.toBeNaN();
    });

    it('con la declaración se guarda su fecha y la API la devuelve', async () => {
      const respuesta = await http()
        .post('/api/v1/usuarios/registro')
        .send(REGISTRO)
        .expect(201);
      expect(Date.parse(respuesta.body.mayoriaEdadDeclaradaEn)).not.toBeNaN();
    });
  });

  describe('D-84: el Cliente con el correo sin verificar', () => {
    it('recibe 403 CORREO_NO_VERIFICADO en el catálogo, pero puede ver su perfil y pedir el código', async () => {
      const { tokenAcceso } = await sesionSinVerificar();
      const conToken = <T extends { set(c: string, v: string): T }>(s: T) =>
        s.set('Authorization', `Bearer ${tokenAcceso}`);

      for (const ruta of [
        '/api/v1/productos',
        '/api/v1/marcas',
        '/api/v1/catalogos',
      ]) {
        const respuesta = await conToken(http().get(ruta)).expect(403);
        expect(respuesta.body.codigo).toBe('CORREO_NO_VERIFICADO');
      }
      await conToken(http().get('/api/v1/usuarios/yo')).expect(200);
      await conToken(
        http().post('/api/v1/usuarios/yo/correo/verificacion'),
      ).expect(204);
    });

    it('tras confirmar el código, ya usa el catálogo', async () => {
      const { tokenAcceso } = await sesionSinVerificar();
      const conToken = <T extends { set(c: string, v: string): T }>(s: T) =>
        s.set('Authorization', `Bearer ${tokenAcceso}`);
      await conToken(
        http().post('/api/v1/usuarios/yo/correo/verificacion'),
      ).expect(204);
      await conToken(http().post('/api/v1/usuarios/yo/correo/confirmacion'))
        .send({ codigo: contexto.correo.ultimoCodigo(CORREO) })
        .expect(204);
      await conToken(http().get('/api/v1/productos')).expect(200);
    });
  });

  describe('D-83: POST /autenticacion/google', () => {
    it('un token que no es de Google → 401 TOKEN_GOOGLE_INVALIDO', async () => {
      const respuesta = await google({ idToken: 'token-falso' }).expect(401);
      expect(respuesta.body.codigo).toBe('TOKEN_GOOGLE_INVALIDO');
    });

    it('si Google no verificó el correo → 422 CORREO_GOOGLE_NO_VERIFICADO', async () => {
      const respuesta = await google({
        idToken: tokenDe(CORREO, false),
      }).expect(422);
      expect(respuesta.body.codigo).toBe('CORREO_GOOGLE_NO_VERIFICADO');
    });

    it('cuenta nueva sin datos → 422 REGISTRO_INCOMPLETO con nombre y correo de Google; con datos → 201 con sesión y correo verificado', async () => {
      const token = tokenDe();
      const incompleto = await google({ idToken: token }).expect(422);
      expect(incompleto.body).toMatchObject({
        codigo: 'REGISTRO_INCOMPLETO',
        detalles: { nombre: 'Ana Google', correo: CORREO },
      });

      const creada = await google({ idToken: token, ...DATOS_GOOGLE }).expect(
        201,
      );
      const sesion = creada.body as CuerpoSesion;
      expect(sesion.usuario.correoVerificadoEn).not.toBeNull();
      await http()
        .get('/api/v1/productos')
        .set('Authorization', `Bearer ${sesion.tokenAcceso}`)
        .expect(200);

      const [fila] = await contexto.fuente.query<
        { google_sub: string; declarada: boolean }[]
      >(
        `SELECT google_sub, mayoria_edad_declarada_en IS NOT NULL AS declarada FROM usuarios WHERE correo = $1`,
        [CORREO],
      );
      expect(fila).toEqual({ google_sub: `sub-${CORREO}`, declarada: true });
      const acciones = await contexto.fuente.query<
        { accion: string; detalle: Record<string, unknown> }[]
      >(
        `SELECT accion, detalle FROM auditoria WHERE accion IN ('USUARIO_REGISTRADO', 'SESION_INICIADA') ORDER BY fecha, id`,
      );
      expect(acciones.map((a) => [a.accion, a.detalle['metodo']])).toEqual([
        ['USUARIO_REGISTRADO', 'GOOGLE'],
        ['SESION_INICIADA', 'GOOGLE'],
      ]);
    });

    it('cuenta nueva con datos inválidos → 400 con todos los campos y no se crea nada', async () => {
      const respuesta = await google({
        idToken: tokenDe(),
        ...DATOS_GOOGLE,
        telefono: '022345678',
        declaraMayorEdad: false,
      }).expect(400);
      const campos = (
        respuesta.body.detalles.errores as { campo: string }[]
      ).map((e) => e.campo);
      expect(campos).toEqual(
        expect.arrayContaining(['telefono', 'declaraMayorEdad']),
      );
      const [{ total }] = await contexto.fuente.query<{ total: string }[]>(
        'SELECT count(*) AS total FROM usuarios',
      );
      expect(Number(total)).toBe(0);
    });

    it('BE-04: registrado con clave y sin verificar → entra con Google; la clave y las sesiones anteriores ya no sirven', async () => {
      const anterior = await sesionSinVerificar();
      const respuesta = await google({ idToken: tokenDe() }).expect(200);
      expect(respuesta.body.usuario.correoVerificadoEn).not.toBeNull();
      await http()
        .get('/api/v1/usuarios/yo')
        .set('Authorization', `Bearer ${anterior.tokenAcceso}`)
        .expect(401);
      await http()
        .post('/api/v1/autenticacion/ingreso/cliente')
        .send({ correo: CORREO, clave: CLAVE })
        .expect(401);
      await google({ idToken: tokenDe() }).expect(200);
    });

    it('D-183: un Cliente con clave y correo verificado → 409 CUENTA_CON_CLAVE_PROPIA y nada cambia', async () => {
      await http().post('/api/v1/usuarios/registro').send(REGISTRO).expect(201);
      await contexto.verificarCorreo();
      const respuesta = await google({ idToken: tokenDe() }).expect(409);
      expect(respuesta.body).toMatchObject({
        codigo: 'CUENTA_CON_CLAVE_PROPIA',
        detalles: { correo: CORREO },
      });
      const [fila] = await contexto.fuente.query<
        { google_sub: string | null; verificado: boolean }[]
      >(
        'SELECT google_sub, correo_verificado_en IS NOT NULL AS verificado FROM usuarios WHERE correo = $1',
        [CORREO],
      );
      expect(fila).toEqual({ google_sub: null, verificado: true });
    });

    it('D-183/D-184: nacida con Google y con celular de otro país, vuelve a entrar con Google', async () => {
      await google({
        idToken: tokenDe(),
        ...DATOS_GOOGLE,
        telefono: '+34 612 345 678',
      }).expect(201);
      const respuesta = await google({ idToken: tokenDe() }).expect(200);
      expect(respuesta.body.usuario.telefono).toBe('+34612345678');
    });

    it('la cuenta del Vendedor → 403; una cuenta desactivada → 403 CUENTA_DESACTIVADA', async () => {
      await contexto.app.get(CrearVendedorCasoUso).ejecutar({
        correo: 'vendedor.google@ejemplo.test',
        nombre: 'Vendedor Google',
        telefono: '0991112233',
        clave: 'Vendedor2026',
      });
      await google({ idToken: tokenDe('vendedor.google@ejemplo.test') }).expect(
        403,
      );

      await http().post('/api/v1/usuarios/registro').send(REGISTRO).expect(201);
      await contexto.fuente.query(
        'UPDATE usuarios SET activo = false WHERE correo = $1',
        [CORREO],
      );
      const respuesta = await google({ idToken: tokenDe() }).expect(403);
      expect(respuesta.body.codigo).toBe('CUENTA_DESACTIVADA');
    });

    it('sin idToken → 400', async () => {
      await google({}).expect(400);
    });
  });
});
