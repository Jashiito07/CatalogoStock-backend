import request from 'supertest';
import { PurgarDatosVencidosCasoUso } from '../src/modulos/usuarios/aplicacion/casos-uso/purgar-datos-vencidos.caso-uso.js';
import { CrearVendedorCasoUso } from '../src/modulos/usuarios/index.js';
import { type AppPruebas, crearAppPruebas } from './preparacion/app-pruebas.js';

/**
 * e2e del contrato perfil-cliente (D-71, D-72, D-73) contra
 * `catalogostock_e2e_pruebas` (D-23).
 */

const VERSION_AVISO = '2026-12-5';
const CLAVE = 'Catalogo2026';
const CORREO = 'ana.perfil@ejemplo.test';
const DIA_MS = 24 * 60 * 60 * 1000;

const REGISTRO = {
  nombre: 'Ana Perfil',
  correo: CORREO,
  telefono: '0991234567',
  clave: CLAVE,
  fechaNacimiento: '1990-05-10',
  declaraMayorEdad: true,
  aceptaPrivacidad: true,
  versionPrivacidad: VERSION_AVISO,
};

interface CuerpoSesion {
  tokenAcceso: string;
  usuario: { id: string };
}

/** Fecha AAAA-MM-DD de hace `anios` años más `dias` días (en UTC, suficiente para las pruebas). */
function haceAnios(anios: number, dias = 0): string {
  const fecha = new Date();
  fecha.setUTCFullYear(fecha.getUTCFullYear() - anios);
  fecha.setUTCDate(fecha.getUTCDate() + dias);
  return fecha.toISOString().slice(0, 10);
}

describe('Perfil del Cliente (e2e): D-71, D-72 y D-73', () => {
  let contexto: AppPruebas;
  const http = () => request(contexto.app.getHttpServer());

  async function sesionCliente(): Promise<CuerpoSesion> {
    await http().post('/api/v1/usuarios/registro').send(REGISTRO).expect(201);
    return (
      await http()
        .post('/api/v1/autenticacion/ingreso/cliente')
        .send({ correo: CORREO, clave: CLAVE })
        .expect(200)
    ).body as CuerpoSesion;
  }

  const editar = (token: string, cuerpo: object) =>
    http()
      .patch('/api/v1/usuarios/yo')
      .set('Authorization', `Bearer ${token}`)
      .send(cuerpo);

  beforeAll(async () => {
    contexto = await crearAppPruebas();
  });

  beforeEach(async () => {
    await contexto.limpiar();
  });

  afterAll(async () => {
    await contexto?.cerrar();
  });

  describe('D-72: registro con fecha de nacimiento de un mayor de 18 años', () => {
    it('guarda la fecha y devuelve fechaNacimiento y verificarCorreoAntesDe (30 días)', async () => {
      const respuesta = await http()
        .post('/api/v1/usuarios/registro')
        .send(REGISTRO)
        .expect(201);

      const cuerpo = respuesta.body as {
        fechaNacimiento: string;
        verificarCorreoAntesDe: string;
        creadoEn: string;
      };
      expect(cuerpo.fechaNacimiento).toBe('1990-05-10');
      expect(
        new Date(cuerpo.verificarCorreoAntesDe).getTime() -
          new Date(cuerpo.creadoEn).getTime(),
      ).toBe(30 * DIA_MS);
    });

    it.each([
      [haceAnios(17), 'Debes ser mayor de 18 años para crear una cuenta.'],
      [haceAnios(18, 2), 'Debes ser mayor de 18 años para crear una cuenta.'],
      ['10/05/1990', 'Ingresa tu fecha de nacimiento.'],
      [undefined, 'Ingresa tu fecha de nacimiento.'],
    ])('fecha %s → 400 con el mensaje del campo y sin crear la cuenta', async (fecha, mensaje) => {
      const respuesta = await http()
        .post('/api/v1/usuarios/registro')
        .send({ ...REGISTRO, fechaNacimiento: fecha })
        .expect(400);

      expect(respuesta.body.detalles.errores).toEqual([
        { campo: 'fechaNacimiento', errores: [mensaje] },
      ]);
      const [{ total }] = await contexto.fuente.query<{ total: string }[]>(
        `SELECT count(*) AS total FROM usuarios`,
      );
      expect(Number(total)).toBe(0);
    });

    it('quien cumplió 18 años ayer sí puede registrarse', async () => {
      await http()
        .post('/api/v1/usuarios/registro')
        .send({ ...REGISTRO, fechaNacimiento: haceAnios(18, -1) })
        .expect(201);
    });
  });

  describe('D-71: PATCH /usuarios/yo', () => {
    it('el Cliente cambia su nombre y su celular; queda USUARIO_ACTUALIZADO sin valores', async () => {
      const cliente = await sesionCliente();

      const respuesta = await editar(cliente.tokenAcceso, {
        nombre: 'Ana María Perfil',
        telefono: '0987654321',
      }).expect(200);

      expect(respuesta.body).toMatchObject({
        nombre: 'Ana María Perfil',
        telefono: '+593987654321',
        correo: CORREO,
      });
      const filas = await contexto.fuente.query<{ detalle: unknown }[]>(
        `SELECT detalle FROM auditoria WHERE accion = 'USUARIO_ACTUALIZADO'`,
      );
      expect(filas).toEqual([{ detalle: { campos: ['nombre', 'telefono'] } }]);
    });

    it('datos inválidos → 400 con los dos campos y sin cambios', async () => {
      const cliente = await sesionCliente();

      const respuesta = await editar(cliente.tokenAcceso, {
        nombre: 'A',
        telefono: '052123456',
      }).expect(400);

      expect(
        (respuesta.body.detalles.errores as { campo: string }[]).map(
          (e) => e.campo,
        ),
      ).toEqual(['nombre', 'telefono']);
    });

    it.each([{ correo: 'otro@ejemplo.test' }, { fechaNacimiento: '1980-01-01' }])(
      'no se puede cambiar %j → 400',
      async (cuerpo) => {
        const cliente = await sesionCliente();
        await editar(cliente.tokenAcceso, cuerpo).expect(400);
      },
    );

    it('el Vendedor recibe 403', async () => {
      await contexto.app.get(CrearVendedorCasoUso).ejecutar({
        nombre: 'Vendedor Perfil',
        correo: 'vendedor.perfil@ejemplo.test',
        telefono: '0987654321',
        clave: 'Vendedor2026',
      });
      const vendedor = (
        await http()
          .post('/api/v1/autenticacion/ingreso/vendedor')
          .send({ correo: 'vendedor.perfil@ejemplo.test', clave: 'Vendedor2026' })
          .expect(200)
      ).body as CuerpoSesion;

      await editar(vendedor.tokenAcceso, { nombre: 'Otro' }).expect(403);
    });

    it('sin sesión → 401', async () => {
      await http().patch('/api/v1/usuarios/yo').send({ nombre: 'X' }).expect(401);
    });
  });

  describe('D-73: la cuenta sin verificar se elimina al vencer el plazo', () => {
    it('la purga diaria la anonimiza con via VENCIMIENTO y el correo queda libre', async () => {
      const cliente = await sesionCliente();
      await contexto.fuente.query(
        `UPDATE usuarios SET limite_verificacion_correo = now() - interval '1 minute' WHERE id = $1`,
        [cliente.usuario.id],
      );

      const resultado = await contexto.app
        .get(PurgarDatosVencidosCasoUso, { strict: false })
        .ejecutar();

      expect(resultado.cuentasSinVerificar).toBe(1);
      const [fila] = await contexto.fuente.query<
        { correo: string; fecha_nacimiento: string | null; eliminado_en: Date | null }[]
      >(`SELECT correo, fecha_nacimiento, eliminado_en FROM usuarios WHERE id = $1`, [
        cliente.usuario.id,
      ]);
      expect(fila.eliminado_en).not.toBeNull();
      expect(fila.fecha_nacimiento).toBeNull();
      expect(fila.correo).toBe(`eliminada-${cliente.usuario.id}@eliminada.invalid`);
      const [eliminada] = await contexto.fuente.query<{ detalle: unknown }[]>(
        `SELECT detalle FROM auditoria WHERE accion = 'CUENTA_ELIMINADA'`,
      );
      expect(eliminada.detalle).toEqual({
        idUsuario: cliente.usuario.id,
        via: 'VENCIMIENTO',
      });
      // El correo se puede volver a registrar.
      await http().post('/api/v1/usuarios/registro').send(REGISTRO).expect(201);
    });

    it('una cuenta dentro del plazo no se toca', async () => {
      await sesionCliente();

      const resultado = await contexto.app
        .get(PurgarDatosVencidosCasoUso, { strict: false })
        .ejecutar();

      expect(resultado.cuentasSinVerificar).toBe(0);
    });
  });
});
