import {
  desplazamiento,
  type Pagina,
  type Paginacion,
} from '../../../../compartido/dominio/paginacion.js';
import type { MarcaPublica } from '../../../marcas/index.js';
import {
  AuditoriaFalsa,
  RelojFalso,
  UnidadDeTrabajoFalsa,
} from '../../../productos/aplicacion/casos-uso/dobles.prueba-spec.js';
import {
  type DisponibilidadCalculada,
  Existencia,
  type Movimiento,
} from '../../dominio/existencia.js';
import type {
  CatalogoProductos,
  DirectorioMarcasInventario,
  DirectorioUsuariosInventario,
  ProductoInventario,
} from '../puertos/directorios.puerto.js';
import type { ExistenciaRepositorio } from '../puertos/existencia.repositorio.js';
import { AjustarStockCasoUso } from './ajustar-stock.caso-uso.js';
import { ListarInventarioCasoUso } from './listar-inventario.caso-uso.js';
import { ListarMovimientosCasoUso } from './listar-movimientos.caso-uso.js';
import { ProgramarReposicionCasoUso } from './programar-reposicion.caso-uso.js';

const VENDEDOR = '00000000-0000-4000-8000-0000000000aa';
const OTRO_VENDEDOR = '00000000-0000-4000-8000-0000000000bb';
const MARCA_A = '00000000-0000-4000-8000-0000000000a1';
const MARCA_B = '00000000-0000-4000-8000-0000000000a2';
const P1 = '00000000-0000-4000-8000-000000000001';
const P2 = '00000000-0000-4000-8000-000000000002';
const P3 = '00000000-0000-4000-8000-000000000003';
const AJENO = '00000000-0000-4000-8000-000000000009';

class ExistenciasEnMemoria implements ExistenciaRepositorio {
  readonly filas = new Map<string, Existencia>();
  readonly movimientos: Movimiento[] = [];

  buscar(idProducto: string): Promise<Existencia | null> {
    return Promise.resolve(this.filas.get(idProducto) ?? null);
  }
  buscarPorProductos(ids: readonly string[]): Promise<Existencia[]> {
    return Promise.resolve(
      ids.flatMap((id) => {
        const fila = this.filas.get(id);
        return fila ? [fila] : [];
      }),
    );
  }
  guardar(existencia: Existencia): Promise<void> {
    this.filas.set(existencia.idProducto, existencia);
    return Promise.resolve();
  }
  registrarMovimiento(movimiento: Movimiento): Promise<void> {
    this.movimientos.push(movimiento);
    return Promise.resolve();
  }
  listarMovimientos(
    idProducto: string,
    paginacion: Paginacion,
  ): Promise<Pagina<Movimiento>> {
    const todos = this.movimientos
      .filter((m) => m.idProducto === idProducto)
      .toReversed();
    const inicio = desplazamiento(paginacion);
    return Promise.resolve({
      elementos: todos.slice(inicio, inicio + paginacion.tamanio),
      pagina: paginacion.pagina,
      tamanio: paginacion.tamanio,
      total: todos.length,
    });
  }
}

interface ProductoFalso extends ProductoInventario {
  idVendedor: string;
}

class ProductosEnMemoria implements CatalogoProductos {
  readonly bloqueos: string[] = [];
  constructor(readonly productos: ProductoFalso[]) {}

  private delVendedor(id: string, idVendedor: string): ProductoFalso | null {
    return (
      this.productos.find((p) => p.id === id && p.idVendedor === idVendedor) ??
      null
    );
  }
  bloquearDelVendedor(
    id: string,
    idVendedor: string,
  ): Promise<ProductoInventario | null> {
    this.bloqueos.push(id);
    return Promise.resolve(this.delVendedor(id, idVendedor));
  }
  buscarDelVendedor(
    id: string,
    idVendedor: string,
  ): Promise<ProductoInventario | null> {
    return Promise.resolve(this.delVendedor(id, idVendedor));
  }
  listarDelVendedor(
    idVendedor: string,
    filtro: { marcaId?: string; clave?: string },
  ): Promise<ProductoInventario[]> {
    return Promise.resolve(
      this.productos
        .filter((p) => p.idVendedor === idVendedor)
        .filter((p) => !filtro.marcaId || p.marcaId === filtro.marcaId)
        .filter(
          (p) => !filtro.clave || p.nombre.toLowerCase().includes(filtro.clave),
        )
        .toSorted((a, b) => a.nombre.localeCompare(b.nombre)),
    );
  }
  buscarPorIds(ids: readonly string[]): Promise<ProductoInventario[]> {
    return Promise.resolve(this.productos.filter((p) => ids.includes(p.id)));
  }
  fijarDisponibilidad(
    id: string,
    disponibilidad: DisponibilidadCalculada,
  ): Promise<ProductoInventario | null> {
    const encontrado = this.productos.find((p) => p.id === id);
    if (!encontrado) {
      return Promise.resolve(null);
    }
    encontrado.disponibilidad = disponibilidad;
    encontrado.disponibilidadAutomatica = true;
    return Promise.resolve(encontrado);
  }
}

function marca(id: string, nombre: string): MarcaPublica {
  return {
    id,
    nombre,
    color: '#2563EB',
    colorAcento: null,
    textoSobreColor: '#FFFFFF',
    textoSobreAcento: null,
    activa: true,
    orden: 0,
    creadaEn: new Date('2026-11-01T00:00:00.000Z'),
  };
}

const marcas: DirectorioMarcasInventario = {
  buscarPorIds: (ids) =>
    Promise.resolve(
      [marca(MARCA_A, 'Yanbal'), marca(MARCA_B, 'Avon')].filter((m) =>
        ids.includes(m.id),
      ),
    ),
};

function producto(
  id: string,
  nombre: string,
  marcaId = MARCA_A,
  idVendedor = VENDEDOR,
): ProductoFalso {
  return {
    id,
    idVendedor,
    codigo: null,
    nombre,
    marcaId,
    disponibilidad: 'DISPONIBLE',
    disponibilidadAutomatica: false,
  };
}

function preparar() {
  const existencias = new ExistenciasEnMemoria();
  const productos = new ProductosEnMemoria([
    producto(P1, 'Crema'),
    producto(P2, 'Labial', MARCA_B),
    producto(P3, 'Perfume'),
    producto(AJENO, 'Ajeno', MARCA_A, OTRO_VENDEDOR),
  ]);
  const unidad = new UnidadDeTrabajoFalsa();
  const auditoria = new AuditoriaFalsa(unidad);
  const reloj = new RelojFalso(new Date('2026-12-03T15:00:00.000Z'));
  let secuencia = 0;
  const generadorId = {
    generar: () =>
      `00000000-0000-4000-8000-0000000001${String(++secuencia).padStart(2, '0')}`,
  };
  const ajustar = new AjustarStockCasoUso(
    existencias,
    productos,
    marcas,
    generadorId,
    reloj,
    unidad,
    auditoria,
  );
  const reposicion = new ProgramarReposicionCasoUso(
    existencias,
    productos,
    marcas,
    reloj,
    unidad,
    auditoria,
  );
  const listar = new ListarInventarioCasoUso(existencias, productos, marcas);
  const usuarios: DirectorioUsuariosInventario = {
    nombres: (ids) =>
      Promise.resolve(
        new Map(ids.filter((id) => id === VENDEDOR).map((id) => [id, 'Jhon'])),
      ),
  };
  const movimientos = new ListarMovimientosCasoUso(
    existencias,
    productos,
    usuarios,
  );
  return {
    existencias,
    productos,
    auditoria,
    ajustar,
    reposicion,
    listar,
    movimientos,
  };
}

describe('AjustarStockCasoUso (RF-INV-01, RF-INV-02, CA-07, CA-08)', () => {
  it('registra el stock, bloquea el producto, fija la disponibilidad y deja INVENTARIO_AJUSTADO en la transacción', async () => {
    const c = preparar();
    const vista = await c.ajustar.ejecutar({
      idVendedor: VENDEDOR,
      idProducto: P1.toUpperCase(),
      cantidad: 0,
      motivo: 'CORRECCION_CONTEO',
    });

    expect(c.productos.bloqueos).toEqual([P1]);
    expect(vista.existencia?.cantidad).toBe(0);
    expect(vista.producto.disponibilidad).toBe('AGOTADO');
    expect(vista.producto.disponibilidadAutomatica).toBe(true);
    expect(vista.marca.nombre).toBe('Yanbal');
    expect(c.existencias.movimientos).toHaveLength(1);
    expect(c.auditoria.registradas).toEqual([
      {
        actividad: {
          accion: 'INVENTARIO_AJUSTADO',
          idUsuario: VENDEDOR,
          entidad: 'PRODUCTO',
          idEntidad: P1,
          detalle: {
            cantidadAnterior: null,
            cantidadNueva: 0,
            motivo: 'CORRECCION_CONTEO',
            disponibilidad: 'AGOTADO',
          },
        },
        enTransaccion: true,
      },
    ]);
  });

  it('la nota no llega a la bitácora', async () => {
    const c = preparar();
    await c.ajustar.ejecutar({
      idVendedor: VENDEDOR,
      idProducto: P1,
      cantidad: 3,
      motivo: 'OTRO',
      nota: 'Muestra para una clienta',
    });
    expect(c.existencias.movimientos[0]?.nota).toBe('Muestra para una clienta');
    expect(
      JSON.stringify(c.auditoria.registradas[0]?.actividad.detalle),
    ).not.toContain('Muestra');
  });

  it('PAN-01: si el stock ya no es el que veía el Vendedor, no lo cambia y dice el actual', async () => {
    const c = preparar();
    const ajuste = { idVendedor: VENDEDOR, idProducto: P1, motivo: 'REPOSICION' };
    // Sin registrar: `null` es lo que veía.
    await c.ajustar.ejecutar({ ...ajuste, cantidad: 3, cantidadVista: null });

    // Lo abrió con 5 y un pedido reservó 2 mientras tanto.
    await expect(
      c.ajustar.ejecutar({ ...ajuste, cantidad: 15, cantidadVista: 5 }),
    ).rejects.toMatchObject({ codigo: 'STOCK_CAMBIADO', detalles: { cantidadActual: 3 } });
    expect(c.existencias.filas.get(P1)?.cantidad).toBe(3);
    expect(c.existencias.movimientos).toHaveLength(1);

    await c.ajustar.ejecutar({ ...ajuste, cantidad: 13, cantidadVista: 3 });
    expect(c.existencias.filas.get(P1)?.cantidad).toBe(13);
    // Un panel anterior no la envía: sigue funcionando.
    await c.ajustar.ejecutar({ ...ajuste, cantidad: 12 });
    expect(c.existencias.filas.get(P1)?.cantidad).toBe(12);
    await expect(
      c.ajustar.ejecutar({ ...ajuste, cantidad: 1, cantidadVista: 'x' }),
    ).rejects.toMatchObject({ codigo: 'DATOS_INVALIDOS' });
  });

  it('la misma cantidad no escribe ni registra', async () => {
    const c = preparar();
    await c.ajustar.ejecutar({
      idVendedor: VENDEDOR,
      idProducto: P1,
      cantidad: 4,
      motivo: 'REPOSICION',
    });
    const vista = await c.ajustar.ejecutar({
      idVendedor: VENDEDOR,
      idProducto: P1,
      cantidad: 4,
      motivo: 'CORRECCION_CONTEO',
    });
    expect(vista.existencia?.cantidad).toBe(4);
    expect(c.existencias.movimientos).toHaveLength(1);
    expect(c.auditoria.acciones()).toEqual(['INVENTARIO_AJUSTADO']);
  });

  it('D-60: un producto de otro Vendedor o inexistente → 404 y nada cambia', async () => {
    const c = preparar();
    for (const idProducto of [AJENO, '00000000-0000-4000-8000-000000000099']) {
      await expect(
        c.ajustar.ejecutar({
          idVendedor: VENDEDOR,
          idProducto,
          cantidad: 1,
          motivo: 'REPOSICION',
        }),
      ).rejects.toMatchObject({ codigo: 'NO_ENCONTRADO' });
    }
    expect(c.existencias.filas.size).toBe(0);
    expect(c.auditoria.registradas).toHaveLength(0);
  });

  it('datos inválidos → 400 sin escribir', async () => {
    const c = preparar();
    await expect(
      c.ajustar.ejecutar({
        idVendedor: VENDEDOR,
        idProducto: P1,
        cantidad: -2,
        motivo: 'REPOSICION',
      }),
    ).rejects.toMatchObject({ codigo: 'DATOS_INVALIDOS' });
    expect(c.existencias.filas.size).toBe(0);
  });
});

describe('ProgramarReposicionCasoUso (RF-INV-04, RN-10)', () => {
  it('sin stock registrado → 409 STOCK_SIN_REGISTRAR', async () => {
    const c = preparar();
    await expect(
      c.reposicion.ejecutar({
        idVendedor: VENDEDOR,
        idProducto: P1,
        pendiente: true,
      }),
    ).rejects.toMatchObject({ codigo: 'STOCK_SIN_REGISTRAR' });
  });

  it('con stock 0, marcar pendiente → PENDIENTE_REPOSICION y queda en la bitácora', async () => {
    const c = preparar();
    await c.ajustar.ejecutar({
      idVendedor: VENDEDOR,
      idProducto: P1,
      cantidad: 0,
      motivo: 'CORRECCION_CONTEO',
    });
    const vista = await c.reposicion.ejecutar({
      idVendedor: VENDEDOR,
      idProducto: P1,
      pendiente: true,
      fecha: '2026-12-20',
    });
    expect(vista.producto.disponibilidad).toBe('PENDIENTE_REPOSICION');
    expect(vista.existencia?.fechaReposicion).toBe('2026-12-20');
    expect(c.auditoria.registradas.at(-1)?.actividad.detalle).toEqual({
      pendienteReposicion: true,
      fechaReposicion: '2026-12-20',
      disponibilidad: 'PENDIENTE_REPOSICION',
    });
  });

  it('sin cambios no registra', async () => {
    const c = preparar();
    await c.ajustar.ejecutar({
      idVendedor: VENDEDOR,
      idProducto: P1,
      cantidad: 0,
      motivo: 'CORRECCION_CONTEO',
    });
    await c.reposicion.ejecutar({
      idVendedor: VENDEDOR,
      idProducto: P1,
      pendiente: false,
    });
    expect(c.auditoria.registradas).toHaveLength(1);
  });

  it('producto de otro Vendedor → 404', async () => {
    const c = preparar();
    await expect(
      c.reposicion.ejecutar({
        idVendedor: VENDEDOR,
        idProducto: AJENO,
        pendiente: true,
      }),
    ).rejects.toMatchObject({ codigo: 'NO_ENCONTRADO' });
  });
});

describe('ListarInventarioCasoUso (RF-INV-01, RF-INV-03)', () => {
  it('lista los productos del Vendedor por marca y nombre, con resumen por estado', async () => {
    const c = preparar();
    await c.ajustar.ejecutar({
      idVendedor: VENDEDOR,
      idProducto: P1,
      cantidad: 0,
      motivo: 'CORRECCION_CONTEO',
    });
    await c.ajustar.ejecutar({
      idVendedor: VENDEDOR,
      idProducto: P2,
      cantidad: 8,
      motivo: 'REPOSICION',
    });

    const { pagina, resumen } = await c.listar.ejecutar({
      idVendedor: VENDEDOR,
      paginacion: { pagina: 1, tamanio: 20 },
    });

    // Avon (Labial) antes que Yanbal (Crema, Perfume); nunca el producto ajeno.
    expect(pagina.elementos.map((v) => v.producto.nombre)).toEqual([
      'Labial',
      'Crema',
      'Perfume',
    ]);
    expect(pagina.total).toBe(3);
    expect(pagina.elementos[2]?.existencia).toBeNull();
    expect(resumen).toEqual({
      sinRegistrar: 1,
      disponibles: 1,
      agotados: 1,
      pendientes: 0,
    });
  });

  it('filtra por estado sin cambiar el resumen y pagina', async () => {
    const c = preparar();
    const sinRegistrar = await c.listar.ejecutar({
      idVendedor: VENDEDOR,
      estado: 'SIN_REGISTRAR',
      paginacion: { pagina: 2, tamanio: 2 },
    });
    expect(sinRegistrar.pagina.total).toBe(3);
    expect(sinRegistrar.pagina.elementos.map((v) => v.producto.nombre)).toEqual(
      ['Perfume'],
    );
    expect(sinRegistrar.resumen.sinRegistrar).toBe(3);

    const agotados = await c.listar.ejecutar({
      idVendedor: VENDEDOR,
      estado: 'AGOTADO',
      paginacion: { pagina: 1, tamanio: 20 },
    });
    expect(agotados.pagina.total).toBe(0);
  });

  it('filtra por marca', async () => {
    const c = preparar();
    const { pagina } = await c.listar.ejecutar({
      idVendedor: VENDEDOR,
      marcaId: MARCA_B.toUpperCase(),
      paginacion: { pagina: 1, tamanio: 20 },
    });
    expect(pagina.elementos.map((v) => v.producto.id)).toEqual([P2]);
  });
});

describe('ListarMovimientosCasoUso (RF-INV-05, CA-08)', () => {
  it('devuelve los movimientos del más reciente al más antiguo con el nombre de quien ajustó', async () => {
    const c = preparar();
    for (const cantidad of [5, 2]) {
      await c.ajustar.ejecutar({
        idVendedor: VENDEDOR,
        idProducto: P1,
        cantidad,
        motivo: 'CORRECCION_CONTEO',
      });
    }
    const pagina = await c.movimientos.ejecutar({
      idVendedor: VENDEDOR,
      idProducto: P1,
      paginacion: { pagina: 1, tamanio: 20 },
    });
    expect(
      pagina.elementos.map((v) => [
        v.movimiento.cantidadAnterior,
        v.movimiento.cantidadNueva,
        v.usuario.nombre,
      ]),
    ).toEqual([
      [5, 2, 'Jhon'],
      [null, 5, 'Jhon'],
    ]);
  });

  it('un usuario que ya no existe se muestra como «Usuario eliminado»', async () => {
    const c = preparar();
    c.existencias.movimientos.push({
      id: '00000000-0000-4000-8000-0000000002f1',
      idProducto: P1,
      cantidadAnterior: null,
      cantidadNueva: 1,
      motivo: 'REPOSICION',
      nota: null,
      idUsuario: OTRO_VENDEDOR,
      creadoEn: new Date('2026-12-01T00:00:00.000Z'),
    });
    const pagina = await c.movimientos.ejecutar({
      idVendedor: VENDEDOR,
      idProducto: P1,
      paginacion: { pagina: 1, tamanio: 20 },
    });
    expect(pagina.elementos[0]?.usuario.nombre).toBe('Usuario eliminado');
  });

  it('producto de otro Vendedor → 404', async () => {
    const c = preparar();
    await expect(
      c.movimientos.ejecutar({
        idVendedor: VENDEDOR,
        idProducto: AJENO,
        paginacion: { pagina: 1, tamanio: 20 },
      }),
    ).rejects.toMatchObject({ codigo: 'NO_ENCONTRADO' });
  });
});
