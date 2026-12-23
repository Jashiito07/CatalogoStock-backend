import { randomUUID } from 'node:crypto';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import request from 'supertest';
import { PlanificadorLecturasEnMemoria } from '../src/modulos/catalogos/infraestructura/lectura/planificador-lecturas.en-memoria.js';
import { crearPdfYanbalSintetico } from '../src/modulos/catalogos/infraestructura/pdf/pdf-sintetico.prueba-spec.js';
import { CrearVendedorCasoUso } from '../src/modulos/usuarios/index.js';
import { type AppPruebas, crearAppPruebas } from './preparacion/app-pruebas.js';

/**
 * e2e del programa de fidelidad (FID; contrato fidelidad.md; D-97 a D-102, D-126 a D-129) contra
 * `catalogostock_e2e_pruebas`. Para no repetir el flujo de pago (cubierto en pagos.e2e) los pedidos se
 * dejan en Preparado con SQL y se entregan con la ruta real `avanzar`.
 */

const VERSION_AVISO = '2026-12-5';
const CLAVE = 'Fidelidad2026';
const CLAVE_VENDEDOR = 'Vendedor2026';
const RAIZ_ALMACENAMIENTO = resolve(process.env.RUTA_ALMACENAMIENTO ?? '');

interface Sesion {
  tokenAcceso: string;
  usuario: { id: string };
}

interface CuerpoPedido {
  id: string;
  subtotal: string;
  descuentoFidelidad: string;
  premioFidelidad: boolean;
  total: string;
}

describe('Programa de fidelidad (e2e): FID', () => {
  let contexto: AppPruebas;
  let vendedor: Sesion;
  let ana: Sesion;
  let catalogo: string;

  const http = () => request(contexto.app.getHttpServer());
  const con = <T extends { set(c: string, v: string): T }>(s: T, sesion: Sesion) =>
    s.set('Authorization', `Bearer ${sesion.tokenAcceso}`);

  /** Dos unidades del código 43873 del PDF sintético (35.00 c/u). */
  const pedir = (sesion: Sesion, usarPremio?: unknown) =>
    con(http().post('/api/v1/pedidos'), sesion).send({
      idCambio: randomUUID(),
      creadoEnDispositivo: new Date(Date.now() - 60_000).toISOString(),
      lineas: [{ tipo: 'ENCARGO', catalogoId: catalogo, codigos: ['43873'], cantidad: 2, precioVisto: '35.00' }],
      ...(usarPremio === undefined ? {} : { usarPremio }),
    });

  async function entregar(idPedido: string): Promise<void> {
    await contexto.fuente.query(`UPDATE pedidos SET estado = 'PREPARADO' WHERE id = $1`, [idPedido]);
    await con(http().post(`/api/v1/pedidos/${idPedido}/avanzar`), vendedor).send({ estado: 'ENTREGADO' }).expect(200);
  }

  async function pedirYEntregar(veces: number): Promise<void> {
    for (let i = 0; i < veces; i++) {
      await entregar(((await pedir(ana).expect(201)).body as CuerpoPedido).id);
    }
  }

  const album = async (sesion: Sesion) =>
    (await con(http().get('/api/v1/fidelidad'), sesion).expect(200)).body as {
      activo: boolean;
      fichas: number;
      premio: { estado: string; pedidoId: string | null } | null;
    };

  beforeAll(async () => {
    if (!RAIZ_ALMACENAMIENTO.startsWith(resolve(tmpdir()))) {
      throw new Error('RUTA_ALMACENAMIENTO de las pruebas debe ser temporal.');
    }
    contexto = await crearAppPruebas();
  });

  beforeEach(async () => {
    await contexto.app.get(PlanificadorLecturasEnMemoria).esperarInactivo();
    await rm(RAIZ_ALMACENAMIENTO, { recursive: true, force: true });
    await contexto.limpiar();
    await contexto.app.get(CrearVendedorCasoUso).ejecutar({
      nombre: 'Vendedora de Prueba',
      correo: 'vendedora.fidelidad@ejemplo.test',
      telefono: '0987654321',
      clave: CLAVE_VENDEDOR,
    });
    vendedor = (
      await http()
        .post('/api/v1/autenticacion/ingreso/vendedor')
        .send({ correo: 'vendedora.fidelidad@ejemplo.test', clave: CLAVE_VENDEDOR })
        .expect(200)
    ).body as Sesion;
    await http()
      .post('/api/v1/usuarios/registro')
      .send({
        nombre: 'Ana Fidelidad',
        correo: 'ana.fidelidad@ejemplo.test',
        telefono: '0991234567',
        clave: CLAVE,
        fechaNacimiento: '1992-03-15',
        declaraMayorEdad: true,
        aceptaPrivacidad: true,
        versionPrivacidad: VERSION_AVISO,
      })
      .expect(201);
    await contexto.verificarCorreo();
    ana = (
      await http()
        .post('/api/v1/autenticacion/ingreso/cliente')
        .send({ correo: 'ana.fidelidad@ejemplo.test', clave: CLAVE })
        .expect(200)
    ).body as Sesion;
    const marca = (
      (await con(http().post('/api/v1/marcas'), vendedor).send({ nombre: 'Yanbal', color: '#2563EB' }).expect(201))
        .body as { id: string }
    ).id;
    const respuesta = await con(http().post('/api/v1/catalogos'), vendedor)
      .field('marcaId', marca)
      .field('nombre', 'Campaña 12 · 2026')
      .attach('archivo', crearPdfYanbalSintetico(), { filename: 'catalogo.pdf', contentType: 'application/pdf' })
      .expect(201);
    await contexto.app.get(PlanificadorLecturasEnMemoria).esperarInactivo();
    catalogo = (respuesta.body as { id: string }).id;
  });

  afterAll(async () => {
    await contexto.app.get(PlanificadorLecturasEnMemoria).esperarInactivo();
    await contexto.cerrar();
  });

  it('D-98/D-99/D-100: 5 entregados dan premio; usarlo descuenta 50 % de una unidad; cancelar lo devuelve', async () => {
    expect(await album(ana)).toEqual({ activo: true, fichasPorPremio: 5, fichas: 0, premio: null });
    await pedirYEntregar(5);
    expect(await album(ana)).toMatchObject({ fichas: 0, premio: { estado: 'DISPONIBLE', pedidoId: null } });

    const conPremio = (await pedir(ana, true).expect(201)).body as CuerpoPedido;
    expect(conPremio).toMatchObject({
      subtotal: '70.00',
      // D-173: 2 unidades de revista → 5 % en la segunda; luego el premio sobre lo que queda.
      descuentoPromociones: '1.75',
      premioFidelidad: true,
      descuentoFidelidad: '17.50',
      total: '50.75',
    });
    expect((await album(ana)).premio).toEqual({ estado: 'RESERVADO', pedidoId: conPremio.id });
    // Uno a la vez: otro pedido que pide el premio sale sin descuento (no falla).
    expect(((await pedir(ana, true).expect(201)).body as CuerpoPedido).descuentoFidelidad).toBe('0.00');

    const cancelado = (
      await con(http().post(`/api/v1/pedidos/${conPremio.id}/cancelar`), ana)
        .send({ idCambio: randomUUID(), motivo: null })
        .expect(200)
    ).body as CuerpoPedido;
    expect(cancelado).toMatchObject({ premioFidelidad: false, descuentoFidelidad: '0.00', total: '68.25' });
    expect((await album(ana)).premio).toEqual({ estado: 'DISPONIBLE', pedidoId: null });

    // Usado al entregar: el álbum se reinicia y ese pedido es la primera ficha del nuevo.
    const otro = (await pedir(ana, true).expect(201)).body as CuerpoPedido;
    await entregar(otro.id);
    expect(await album(ana)).toMatchObject({ fichas: 1, premio: null });
    const [fila] = await contexto.fuente.query<{ descuento_fidelidad: string }[]>(
      'SELECT descuento_fidelidad FROM pedidos WHERE id = $1',
      [otro.id],
    );
    expect(fila?.descuento_fidelidad).toBe('17.50');
  });

  it('D-102/D-128: el Vendedor apaga el programa (bitácora); apagado no da fichas ni descuento', async () => {
    expect((await con(http().get('/api/v1/fidelidad/programa'), vendedor).expect(200)).body).toEqual({ activo: true });
    await con(http().patch('/api/v1/fidelidad/programa'), vendedor).send({ activo: 'no' }).expect(400);
    await con(http().patch('/api/v1/fidelidad/programa'), ana).send({ activo: false }).expect(403);
    await con(http().get('/api/v1/fidelidad'), vendedor).expect(403);
    await pedirYEntregar(5);

    expect((await con(http().patch('/api/v1/fidelidad/programa'), vendedor).send({ activo: false }).expect(200)).body).toEqual({
      activo: false,
    });
    await pedirYEntregar(1);
    expect(await album(ana)).toMatchObject({ activo: false, fichas: 0, premio: { estado: 'DISPONIBLE' } });
    expect(((await pedir(ana, true).expect(201)).body as CuerpoPedido).descuentoFidelidad).toBe('0.00');
    await pedir(ana, 'si').expect(400);

    const registros = await contexto.fuente.query<{ detalle: Record<string, unknown> }[]>(
      `SELECT detalle FROM auditoria WHERE accion = 'PROGRAMA_FIDELIDAD_CAMBIADO'`,
    );
    expect(registros).toEqual([{ detalle: { activo: false } }]);
  });
});
