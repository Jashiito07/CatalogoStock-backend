import { describe, expect, it } from 'vitest';
import { Dinero } from '../../../../compartido/dominio/dinero.js';
import type { RegistrarActividad, ServicioAuditoria } from '../../../auditoria/index.js';
import type { ActorAutenticado } from '../../../usuarios/index.js';
import type { EstadoPedido } from '../../dominio/estado-pedido.js';
import { type LineaPedido, Pedido } from '../../dominio/pedido.js';
import type { CodigoParaPedido, PedidoRepositorio } from '../puertos/pedidos.puertos.js';
import { ResolverLineaSinPrecioCasoUso } from './resolver-linea-sin-precio.caso-uso.js';

const AHORA = new Date('2026-12-22T12:00:00Z');
const VENDEDOR = { id: 'vendedor', rol: 'VENDEDOR' } as ActorAutenticado;

const codigo = (c: string, extra: Partial<CodigoParaPedido> = {}): CodigoParaPedido => ({
  codigo: c,
  nombre: `Producto ${c}`,
  precio: Dinero.desdeTexto('20.00'),
  combinacion: null,
  dosPorUno: false,
  pagina: 1,
  ...extra,
});
const INDICE = new Map(
  [
    codigo('100', { regalo: 'Jabón' }),
    codigo('200', { combinacion: { grupo: 'g', parte: 1 } }),
    codigo('201', { combinacion: { grupo: 'g', parte: 2 } }),
  ].map((c) => [c.codigo, c]),
);

const linea = (extra: Partial<LineaPedido>): LineaPedido => ({
  id: 'buena',
  posicion: 0,
  tipo: 'ENCARGO',
  productoId: null,
  catalogoId: 'vigente',
  codigos: ['300'],
  nombre: 'Colonia',
  precioUnitario: Dinero.desdeTexto('10.00'),
  cantidad: 1,
  cantidadReservada: 0,
  senal: null,
  precioAnterior: null,
  porcentajePromocion: 5,
  ...extra,
});
const SIN_PRECIO = linea({
  id: 'mala',
  posicion: 1,
  catalogoId: 'archivado',
  codigos: ['999'],
  nombre: 'Código 999 (no vigente)',
  precioUnitario: null,
  cantidad: 2,
  senal: 'CODIGO_NO_VIGENTE',
  porcentajePromocion: 0,
});

function preparar(estado: EstadoPedido = 'RECIBIDO', lineas = [linea({}), SIN_PRECIO], enRevision = true) {
  const datos = {
    id: 'pedido',
    numero: 1,
    idCliente: 'cliente',
    idVendedor: 'vendedor',
    estado,
    enRevision,
    nota: null,
    destinatario: null,
    notaRevision: null,
    creadoEnDispositivo: AHORA,
    creadoEn: AHORA,
    actualizadoEn: AHORA,
    cancelacion:
      estado === 'CANCELADO' ? { por: 'CLIENTE' as const, motivo: null, en: AHORA } : null,
    idPremioFidelidad: null,
    lineas,
  };
  const guardados: Pedido[] = [];
  const registros: RegistrarActividad[] = [];
  const buscar = async () => Pedido.reconstituir(datos);
  const caso = new ResolverLineaSinPrecioCasoUso(
    { buscarPorId: buscar, bloquearPorId: buscar, guardar: async (p: Pedido) => void guardados.push(p) } as unknown as PedidoRepositorio,
    {
      codigosParaPedido: async () => null,
      codigosVigentes: async (_catalogo, codigos) => ({
        catalogoId: 'vigente',
        idVendedor: 'vendedor',
        codigos: codigos.flatMap((c) => INDICE.get(c) ?? []),
      }),
    },
    { ahora: () => AHORA },
    { ejecutar: (tarea: () => Promise<Pedido>) => tarea() } as never,
    { registrar: async (r: RegistrarActividad) => void registros.push(r) } as unknown as ServicioAuditoria,
  );
  return { caso, guardados, registros, pedido: Pedido.reconstituir(datos) };
}

const en = (estado: EstadoPedido) => preparar(estado, undefined, false).pedido;

function codigoDe(accion: () => unknown): string {
  try {
    accion();
  } catch (error) {
    return (error as { codigo: string }).codigo;
  }
  return 'SIN_ERROR';
}

describe('D-185 / BE-01: producto sin precio', () => {
  it('cambiarlo toma nombre, precio y regalo del catálogo vigente, conserva la cantidad y deja el pedido en revisión', async () => {
    const { caso, guardados, registros } = preparar('PENDIENTE_PAGO', undefined, false);
    const pedido = await caso.cambiar(VENDEDOR, 'pedido', 'mala', [' 100 ']);
    expect(pedido.lineas[1]).toMatchObject({
      id: 'mala',
      catalogoId: 'vigente',
      codigos: ['100'],
      nombre: 'Producto 100',
      regalo: 'Jabón',
      cantidad: 2,
      senal: null,
      porcentajePromocion: 5,
    });
    // 10 + 2 × 20 - 5 % de la 2.ª unidad.
    expect(pedido.total.aTexto()).toBe('49.00');
    expect(pedido.enRevision).toBe(true);
    expect(guardados).toEqual([pedido]);
    expect(registros[0]?.detalle).toMatchObject({ lineaSinPrecio: 'CAMBIADA' });
  });

  it('consultar muestra cómo quedaría y no guarda nada', async () => {
    const { caso, guardados } = preparar();
    expect(await caso.consultar(VENDEDOR, 'pedido', 'mala', ['201', '200'])).toMatchObject({
      nombre: 'Set: Producto 200 + Producto 201',
      porcentajePromocion: 2,
    });
    expect(guardados).toEqual([]);
  });

  it.each([
    ['un código que no está', ['555'], 'CODIGO_NO_DISPONIBLE'],
    ['una parte sola de un SET', ['200'], 'CODIGO_NO_DISPONIBLE'],
    ['dos códigos que no combinan', ['100', '200'], 'CODIGO_NO_DISPONIBLE'],
    ['un texto que no es un código', ['¿?'], 'DATOS_INVALIDOS'],
  ])('no se cambia por %s', async (_caso, codigos, error) => {
    const { caso, guardados } = preparar();
    await expect(
      Promise.resolve().then(() => caso.cambiar(VENDEDOR, 'pedido', 'mala', codigos)),
    ).rejects.toMatchObject({ codigo: error });
    expect(guardados).toEqual([]);
  });

  it('no se repite un código que ya está en el pedido', async () => {
    const { caso } = preparar('RECIBIDO', [linea({ codigos: ['100'] }), SIN_PRECIO]);
    await expect(caso.cambiar(VENDEDOR, 'pedido', 'mala', ['100'])).rejects.toMatchObject({ codigo: 'CODIGO_REPETIDO' });
  });

  it('quitarlo no cambia el total ni la revisión, también después de pagar', async () => {
    const { caso, pedido: antes } = preparar('PAGO_CONFIRMADO', undefined, false);
    const pedido = await caso.quitar(VENDEDOR, 'pedido', 'mala');
    expect(pedido.lineas.map((l) => l.id)).toEqual(['buena']);
    expect(pedido.total.aTexto()).toBe(antes.total.aTexto());
    expect(pedido.enRevision).toBe(false);
  });

  it('con un pago hecho no se cambia, porque subiría el total', async () => {
    const { caso } = preparar('PAGO_CONFIRMADO');
    await expect(caso.cambiar(VENDEDOR, 'pedido', 'mala', ['100'])).rejects.toMatchObject({ codigo: 'PEDIDO_NO_MODIFICABLE' });
  });

  it.each(['ENTREGADO', 'CANCELADO'] as const)('en %s no se quita nada', async (estado) => {
    await expect(preparar(estado).caso.quitar(VENDEDOR, 'pedido', 'mala')).rejects.toMatchObject({
      codigo: 'TRANSICION_NO_PERMITIDA',
    });
  });

  it('no toca productos con precio, ni el único del pedido, ni una línea que ya no está', async () => {
    const { caso } = preparar();
    await expect(caso.quitar(VENDEDOR, 'pedido', 'buena')).rejects.toMatchObject({ codigo: 'LINEA_CON_PRECIO' });
    await expect(caso.quitar(VENDEDOR, 'pedido', 'otra')).rejects.toMatchObject({ codigo: 'LINEA_NO_ENCONTRADA' });
    await expect(preparar('RECIBIDO', [SIN_PRECIO]).caso.quitar(VENDEDOR, 'pedido', 'mala')).rejects.toMatchObject({
      codigo: 'UNICA_LINEA',
    });
  });

  it('otro vendedor o el cliente reciben 404', async () => {
    const { caso } = preparar();
    for (const actor of [{ ...VENDEDOR, id: 'otro' }, { id: 'cliente', rol: 'CLIENTE' } as ActorAutenticado]) {
      await expect(caso.quitar(actor, 'pedido', 'mala')).rejects.toMatchObject({ codigo: 'PEDIDO_NO_ENCONTRADO' });
      await expect(caso.consultar(actor, 'pedido', 'mala', ['100'])).rejects.toMatchObject({ codigo: 'PEDIDO_NO_ENCONTRADO' });
    }
  });

  it('con un producto sin precio no se paga, no se resuelve la revisión ni se avanza', () => {
    expect(codigoDe(() => en('RECIBIDO').transicionar('PENDIENTE_PAGO', 'CLIENTE', AHORA))).toBe('PEDIDO_EN_REVISION');
    expect(codigoDe(() => en('PENDIENTE_PAGO').transicionar('PAGO_EN_REVISION', 'CLIENTE', AHORA))).toBe('PEDIDO_EN_REVISION');
    expect(codigoDe(() => en('PAGO_CONFIRMADO').transicionar('CONFIRMADO', 'VENDEDOR', AHORA))).toBe('LINEA_SIN_PRECIO');
    expect(codigoDe(() => en('CONFIRMADO').transicionar('PREPARADO', 'VENDEDOR', AHORA))).toBe('LINEA_SIN_PRECIO');
    expect(codigoDe(() => en('PREPARADO').transicionar('ENTREGADO', 'VENDEDOR', AHORA))).toBe('LINEA_SIN_PRECIO');
    expect(codigoDe(() => preparar().pedido.resolverRevision('Llega el lunes', AHORA))).toBe('LINEA_SIN_PRECIO');
    // Cancelar siempre queda disponible, y un pago ya enviado sí se responde.
    expect(en('RECIBIDO').cancelar('CLIENTE', null, AHORA).estado).toBe('CANCELADO');
    expect(en('PAGO_EN_REVISION').transicionar('PAGO_CONFIRMADO', 'VENDEDOR', AHORA).estado).toBe('PAGO_CONFIRMADO');
    expect(en('PAGO_EN_REVISION').transicionar('PAGO_RECHAZADO', 'VENDEDOR', AHORA).estado).toBe('PAGO_RECHAZADO');
  });
});
