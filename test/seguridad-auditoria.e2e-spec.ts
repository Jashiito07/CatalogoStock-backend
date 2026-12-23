import { JwtService } from '@nestjs/jwt';
import request from 'supertest';
import { PurgarDatosVencidosCasoUso } from '../src/modulos/usuarios/aplicacion/casos-uso/purgar-datos-vencidos.caso-uso.js';
import { CrearVendedorCasoUso } from '../src/modulos/usuarios/index.js';
import { type AppPruebas, crearAppPruebas } from './preparacion/app-pruebas.js';

/**
 * e2e de los arreglos de la auditoría de seguridad E3 (docs/seguridad/
 * auditoria-2026-12.md) contra `catalogostock_e2e_pruebas` (D-23):
 *
 * - S-06 (D-66): el acceso se corta al instante al cerrar sesión, desactivar o
 *   eliminar la cuenta, y el rol sale de la base.
 * - S-11 (D-67): al eliminar la cuenta, su correo se anonimiza en la bitácora.
 * - S-12 (D-68): purga de sesiones, códigos y correos intentados.
 * - S-16: `Cache-Control: no-store` y `Permissions-Policy`.
 * - S-17 y S-22: JSON muy anidado o con `__proto__` → 400.
 * - S-24: JSON demasiado grande → 413 `CUERPO_DEMASIADO_GRANDE`.
 */

const VERSION_AVISO = '2026-12-5';
const CLAVE = 'Catalogo2026';
const CLAVE_VENDEDOR = 'Vendedor2026';
const CORREO_VENDEDOR = 'vendedor.seguridad@ejemplo.test';
const CORREO_CLIENTE = 'cliente.seguridad@ejemplo.test';
const DIA_MS = 24 * 60 * 60 * 1000;

interface CuerpoSesion {
  tokenAcceso: string;
  tokenRenovacion: string;
  usuario: { id: string; rol: string };
}

function conToken<T extends { set(campo: string, valor: string): T }>(
  solicitud: T,
  token: string,
): T {
  return solicitud.set('Authorization', `Bearer ${token}`);
}

describe('Auditoría E3 (e2e): arreglos de seguridad del backend', () => {
  let contexto: AppPruebas;

  const http = () => request(contexto.app.getHttpServer());

  async function sesionCliente(): Promise<CuerpoSesion> {
    await http()
      .post('/api/v1/usuarios/registro')
      .send({
        nombre: 'Clienta de Seguridad',
        correo: CORREO_CLIENTE,
        telefono: '0991234567',
        clave: CLAVE,
        declaraMayorEdad: true,
        aceptaPrivacidad: true,
        fechaNacimiento: '1990-05-10',
        versionPrivacidad: VERSION_AVISO,
      })
      .expect(201);
    await contexto.verificarCorreo();
    const respuesta = await http()
      .post('/api/v1/autenticacion/ingreso/cliente')
      .send({ correo: CORREO_CLIENTE, clave: CLAVE })
      .expect(200);
    return respuesta.body as CuerpoSesion;
  }

  async function sesionVendedor(): Promise<CuerpoSesion> {
    await contexto.app.get(CrearVendedorCasoUso).ejecutar({
      nombre: 'Vendedor de Seguridad',
      correo: CORREO_VENDEDOR,
      telefono: '0987654321',
      clave: CLAVE_VENDEDOR,
    });
    const respuesta = await http()
      .post('/api/v1/autenticacion/ingreso/vendedor')
      .send({ correo: CORREO_VENDEDOR, clave: CLAVE_VENDEDOR })
      .expect(200);
    return respuesta.body as CuerpoSesion;
  }

  const yo = (token: string) =>
    conToken(http().get('/api/v1/usuarios/yo'), token);

  beforeAll(async () => {
    contexto = await crearAppPruebas();
  });

  beforeEach(async () => {
    await contexto.limpiar();
  });

  afterAll(async () => {
    await contexto?.cerrar();
  });

  describe('S-06 / D-66: el acceso se corta al instante', () => {
    it('el token de acceso lleva sid igual a la familia de la sesión', async () => {
      const cliente = await sesionCliente();
      const contenido = await contexto.app
        .get(JwtService, { strict: false })
        .verifyAsync<{ sid: string }>(cliente.tokenAcceso);
      const [fila] = await contexto.fuente.query<{ familia: string }[]>(
        'SELECT familia FROM sesiones WHERE id_usuario = $1',
        [cliente.usuario.id],
      );

      expect(contenido.sid).toBe(fila.familia);
    });

    it('después de cerrar sesión, el token de acceso de esa sesión ya no sirve (401 NO_AUTENTICADO)', async () => {
      const cliente = await sesionCliente();
      await yo(cliente.tokenAcceso).expect(200);

      await conToken(
        http().post('/api/v1/autenticacion/salida'),
        cliente.tokenAcceso,
      )
        .send({ tokenRenovacion: cliente.tokenRenovacion })
        .expect(204);

      const respuesta = await yo(cliente.tokenAcceso).expect(401);
      expect(respuesta.body.codigo).toBe('NO_AUTENTICADO');
      await conToken(http().get('/api/v1/catalogos'), cliente.tokenAcceso).expect(
        401,
      );
    });

    it('cerrar una sesión no corta las otras sesiones de la misma cuenta', async () => {
      const primera = await sesionCliente();
      const segunda = (
        await http()
          .post('/api/v1/autenticacion/ingreso/cliente')
          .send({ correo: CORREO_CLIENTE, clave: CLAVE })
          .expect(200)
      ).body as CuerpoSesion;

      await conToken(
        http().post('/api/v1/autenticacion/salida'),
        primera.tokenAcceso,
      )
        .send({ tokenRenovacion: primera.tokenRenovacion })
        .expect(204);

      await yo(primera.tokenAcceso).expect(401);
      await yo(segunda.tokenAcceso).expect(200);
    });

    it('al desactivar a un Cliente, su token deja de servir en productos y catálogos', async () => {
      const cliente = await sesionCliente();
      const vendedor = await sesionVendedor();
      await conToken(http().get('/api/v1/productos'), cliente.tokenAcceso).expect(
        200,
      );

      await conToken(
        http().patch(`/api/v1/usuarios/${cliente.usuario.id}/estado`),
        vendedor.tokenAcceso,
      )
        .send({ activo: false })
        .expect(200);

      for (const ruta of ['/api/v1/productos', '/api/v1/catalogos']) {
        const respuesta = await conToken(
          http().get(ruta),
          cliente.tokenAcceso,
        ).expect(401);
        expect(respuesta.body.codigo).toBe('NO_AUTENTICADO');
      }
    });

    it('al eliminar la cuenta, su token deja de servir', async () => {
      const cliente = await sesionCliente();

      await conToken(
        http().post('/api/v1/usuarios/yo/eliminacion'),
        cliente.tokenAcceso,
      )
        .send({ clave: CLAVE })
        .expect(204);

      const respuesta = await yo(cliente.tokenAcceso).expect(401);
      expect(respuesta.body.codigo).toBe('NO_AUTENTICADO');
    });

    it('el rol se toma de la base: un token con rol VENDEDOR de un Cliente recibe 403', async () => {
      const cliente = await sesionCliente();
      const jwt = contexto.app.get(JwtService, { strict: false });
      const original = await jwt.verifyAsync<{ sid: string }>(
        cliente.tokenAcceso,
      );
      const alterado = await jwt.signAsync(
        { sub: cliente.usuario.id, rol: 'VENDEDOR', sid: original.sid },
        { expiresIn: 900 },
      );

      await conToken(http().get('/api/v1/auditoria'), alterado).expect(403);
    });

    it('un token anterior a D-66 (sin sid) → 401 TOKEN_VENCIDO, para que la app lo renueve', async () => {
      const cliente = await sesionCliente();
      const sinSid = await contexto.app
        .get(JwtService, { strict: false })
        .signAsync(
          { sub: cliente.usuario.id, rol: 'CLIENTE' },
          { expiresIn: 900 },
        );

      const respuesta = await yo(sinSid).expect(401);
      expect(respuesta.body.codigo).toBe('TOKEN_VENCIDO');

      // La renovación sigue funcionando y entrega un token con sid.
      const renovada = await http()
        .post('/api/v1/autenticacion/renovacion')
        .send({ tokenRenovacion: cliente.tokenRenovacion })
        .expect(200);
      await yo((renovada.body as CuerpoSesion).tokenAcceso).expect(200);
    });

    it('después de renovar, el token de acceso anterior de la misma familia sigue sirviendo hasta vencer', async () => {
      const cliente = await sesionCliente();

      await http()
        .post('/api/v1/autenticacion/renovacion')
        .send({ tokenRenovacion: cliente.tokenRenovacion })
        .expect(200);

      await yo(cliente.tokenAcceso).expect(200);
    });
  });

  describe('S-11 / D-67: el correo se anonimiza en la bitácora al eliminar la cuenta', () => {
    it('los ingresos fallidos con su correo quedan con el correo anónimo', async () => {
      const cliente = await sesionCliente();
      await http()
        .post('/api/v1/autenticacion/ingreso/cliente')
        .send({ correo: CORREO_CLIENTE.toUpperCase(), clave: 'ClaveMala2026' })
        .expect(401);
      const correosAntes = await contexto.fuente.query<{ correo: string }[]>(
        `SELECT detalle->>'correo' AS correo FROM auditoria WHERE detalle ? 'correo'`,
      );
      expect(correosAntes.map((f) => f.correo)).toContain(CORREO_CLIENTE);

      await conToken(
        http().post('/api/v1/usuarios/yo/eliminacion'),
        cliente.tokenAcceso,
      )
        .send({ clave: CLAVE })
        .expect(204);

      const texto = JSON.stringify(
        await contexto.fuente.query('SELECT detalle FROM auditoria'),
      );
      expect(texto).not.toContain(CORREO_CLIENTE);
      expect(texto).toContain(
        `eliminada-${cliente.usuario.id}@eliminada.invalid`,
      );
    });
  });

  describe('S-12 / D-68: purga de retención', () => {
    it('borra lo que cumplió su plazo y conserva lo reciente', async () => {
      const cliente = await sesionCliente();
      await http()
        .post('/api/v1/autenticacion/ingreso/cliente')
        .send({ correo: CORREO_CLIENTE, clave: 'ClaveMala2026' })
        .expect(401);
      const haceMucho = new Date(Date.now() - 100 * DIA_MS);
      // Una sesión cerrada hace 100 días y un ingreso fallido de hace 100 días.
      await contexto.fuente.query(
        `INSERT INTO sesiones (id_usuario, familia, canal, hash_token, fecha_creacion, fecha_vencimiento, fecha_revocacion, motivo_revocacion)
         VALUES ($1, gen_random_uuid(), 'APP', repeat('a', 64), $2, $3, $3, 'CERRADA')`,
        [cliente.usuario.id, haceMucho, new Date(haceMucho.getTime() + DIA_MS)],
      );
      await contexto.fuente.query(
        `UPDATE auditoria SET fecha = $1 WHERE accion = 'SESION_FALLIDA'`,
        [haceMucho],
      );

      const resultado = await contexto.app
        .get(PurgarDatosVencidosCasoUso, { strict: false })
        .ejecutar();

      expect(resultado).toMatchObject({ sesiones: 1, correosIntentados: 1 });
      const [{ total }] = await contexto.fuente.query<{ total: string }[]>(
        `SELECT count(*) AS total FROM auditoria WHERE accion = 'SESION_FALLIDA'`,
      );
      expect(Number(total)).toBe(0);
      // La sesión vigente se conserva.
      await yo(cliente.tokenAcceso).expect(200);
    });
  });

  describe('Cabeceras y cuerpos (S-16, S-17, S-22, S-24)', () => {
    it('S-16: la API responde Cache-Control no-store y Permissions-Policy', async () => {
      const respuesta = await http()
        .post('/api/v1/autenticacion/ingreso/cliente')
        .send({ correo: 'nadie@ejemplo.test', clave: CLAVE });

      expect(respuesta.headers['cache-control']).toBe('no-store');
      expect(respuesta.headers['permissions-policy']).toContain('camera=()');
    });

    it('S-17: un JSON con 5000 niveles → 400 DATOS_INVALIDOS (no 500)', async () => {
      const profundo = '{"a":'.repeat(5000) + '1' + '}'.repeat(5000);

      const respuesta = await http()
        .post('/api/v1/usuarios/registro')
        .set('Content-Type', 'application/json')
        .send(profundo)
        .expect(400);

      expect(respuesta.body.codigo).toBe('DATOS_INVALIDOS');
      expect(respuesta.body.detalles.errores[0].campo).toBe('cuerpo');
    });

    it('S-22: un JSON con la clave __proto__ → 400 DATOS_INVALIDOS', async () => {
      const respuesta = await http()
        .post('/api/v1/autenticacion/ingreso/cliente')
        .set('Content-Type', 'application/json')
        .send('{"correo":"a@b.com","clave":"x","__proto__":{"admin":true}}')
        .expect(400);

      expect(respuesta.body.detalles.errores).toEqual([
        { campo: 'cuerpo', errores: ['El cuerpo contiene una clave no permitida.'] },
      ]);
    });

    it('S-24: un JSON demasiado grande → 413 CUERPO_DEMASIADO_GRANDE', async () => {
      const respuesta = await http()
        .post('/api/v1/autenticacion/ingreso/cliente')
        .send({ correo: 'a@b.com', clave: 'x'.repeat(6 * 1024 * 1024) })
        .expect(413);

      expect(respuesta.body.codigo).toBe('CUERPO_DEMASIADO_GRANDE');
    });
  });
});
