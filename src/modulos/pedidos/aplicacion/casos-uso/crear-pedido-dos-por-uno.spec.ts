import { describe, expect, it } from 'vitest';
import { Dinero } from '../../../../compartido/dominio/dinero.js';
import type { ServicioAuditoria } from '../../../auditoria/index.js';
import { MENSAJE_COSTO_ENCOMIENDA, validarCostoEncomienda } from '../../dominio/entrega.js';
import type { Pedido } from '../../dominio/pedido.js';
import type { CodigoParaPedido, Conflicto, PedidoRepositorio } from '../puertos/pedidos.puertos.js';
import { nombreConTono, regaloDe } from '../../infraestructura/modulos/adaptadores-modulos.js';
import { CrearPedidoCasoUso } from './crear-pedido.caso-uso.js';

const CATALOGO = '8f14e45f-ceea-4672-9c3d-0b5a1c2d3e4f';
const CLIENTE = '1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed';

const codigo = (c: string, nombre: string, extra: Partial<CodigoParaPedido> = {}): CodigoParaPedido => ({
  codigo: c,
  nombre,
  precio: Dinero.desdeTexto('26.00'),
  combinacion: null,
  dosPorUno: true,
  pagina: 27,
  ...extra,
});

const INDICE = new Map(
  [
    codigo('2190', 'Mango'),
    codigo('2189', 'Berry'),
    codigo('5071', 'Labial', { pagina: 72 }),
    codigo('2037', 'Perfume', { dosPorUno: false }),
    codigo('679', 'Colonia Niños', { dosPorUno: false, regalo: 'Jabón en Barra, 90 g' }),
  ].map((c) => [c.codigo, c]),
);

/** Crea un pedido de una línea con esos códigos y devuelve su línea y los conflictos. */
async function pedir(codigos: string[], cantidad = 1, destinatario?: unknown, entrega?: unknown) {
  const conflictos: Conflicto[] = [];
  let id = 0;
  const caso = new CrearPedidoCasoUso(
    { siguienteNumero: async () => 1, guardar: async () => undefined } as unknown as PedidoRepositorio,
    { buscar: async () => null, registrar: async () => undefined },
    { registrar: async (nuevos: Conflicto[]) => void conflictos.push(...nuevos) } as never,
    { buscarPorIds: async () => [] },
    { activas: async () => new Set() },
    {
      codigosVigentes: async () => null,
      codigosParaPedido: async (_catalogo, pedidos) => ({
        idVendedor: 'vendedor',
        codigos: pedidos.flatMap((c) => INDICE.get(c) ?? []),
      }),
    },
    { reservar: async () => 0, liberar: async () => undefined },
    { generar: () => `id-${++id}` },
    { ahora: () => new Date('2026-12-21T12:00:00Z') },
    { ejecutar: (tarea: () => Promise<Pedido>) => tarea() } as never,
    { registrar: async () => undefined } as unknown as ServicioAuditoria,
    { delivery: async () => ({ costo: Dinero.desdeTexto('1.50'), ciudad: 'Portoviejo' }) },
  );
  const { pedido } = await caso.ejecutar({
    idCliente: CLIENTE,
    idCambio: '9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d',
    creadoEnDispositivo: '2026-12-21T11:59:00Z',
    destinatario,
    entrega,
    lineas: [{ tipo: 'ENCARGO', catalogoId: CATALOGO, codigos, cantidad, precioVisto: '26.00' }],
  });
  return { pedido, linea: pedido.lineas[0], conflictos };
}

describe('oferta 2x1: se paga uno y se llevan dos (D-171, DEC-119)', () => {
  it('Mango + Berry entran en una línea y se cobran US$ 26.00 una sola vez', async () => {
    const { linea, conflictos } = await pedir(['2190', '2189']);
    expect(linea).toMatchObject({ nombre: '2x1: Mango + Berry', codigos: ['2190', '2189'], cantidad: 1, senal: null });
    expect(linea?.precioUnitario?.aTexto()).toBe('26.00');
    expect(conflictos).toEqual([]);
  });

  it('se puede repetir el mismo producto', async () => {
    expect((await pedir(['2190', '2190'])).linea).toMatchObject({ nombre: '2x1: Mango + Mango', senal: null });
  });

  it('no se combina con otra oferta ni con un producto que no es 2x1', async () => {
    expect((await pedir(['2190', '5071'])).linea?.senal).toBe('CODIGO_NO_VIGENTE');
    expect((await pedir(['2190', '2037'])).linea?.senal).toBe('CODIGO_NO_VIGENTE');
    expect((await pedir(['2037', '2037'])).linea?.senal).toBe('CODIGO_NO_VIGENTE');
  });

  it('una app anterior que envía un solo código sigue funcionando', async () => {
    expect((await pedir(['2190'])).linea).toMatchObject({ nombre: 'Mango', senal: null });
  });

  it('D-182: la línea guarda el regalo que trae el producto', async () => {
    expect((await pedir(['679'])).linea?.regalo).toBe('Jabón en Barra, 90 g');
    expect((await pedir(['2037'])).linea?.regalo).toBeNull();
    expect(regaloDe('Colonia. Cont. 200 ml. ¡GRATIS! Loción Perfumada. Cont. 200 ml. Hidrata.')).toBe('Loción Perfumada, 200 ml');
    expect(regaloDe('¡GRATIS! Cosmetiquera.')).toBe('Cosmetiquera');
    expect(regaloDe('Cont. 200 ml.')).toBeNull();
    expect(regaloDe(null)).toBeNull();
  });

  it('D-184: el pedido guarda quién recibe en Ecuador; con datos incompletos o de otro país falla', async () => {
    const maria = { nombre: ' María  López ', telefono: '099 123 4567', ciudad: 'Manta' };
    expect((await pedir(['2037'], 1, maria)).pedido.destinatario).toEqual({
      nombre: 'María López',
      telefono: '+593991234567',
      ciudad: 'Manta',
    });
    expect((await pedir(['2037'])).pedido.destinatario).toBeNull();
    for (const malo of [{ ...maria, telefono: '+34612345678' }, { ...maria, ciudad: '' }, { ...maria, nombre: 'M' }, 'María']) {
      await expect(pedir(['2037'], 1, malo)).rejects.toMatchObject({ codigo: 'DATOS_INVALIDOS' });
    }
  });

  it('el pedido dice el tono aunque el catálogo solo lo traiga en la descripción', () => {
    expect(nombreConTono('Esmalte de Uñas', 'Tono: Rojo Carmesí. Cont. 8 ml.')).toBe('Esmalte de Uñas – Rojo Carmesí');
    expect(nombreConTono('BB Lips – Natural', 'Tono: Natural.')).toBe('BB Lips – Natural');
    expect(nombreConTono('Mango', 'Cont. 200 ml')).toBe('Mango');
    expect(nombreConTono('Mango', null)).toBe('Mango');
  });
});

const ana = (ciudad: string) => ({ nombre: 'Ana Vera', telefono: '0991234567', ciudad });

describe('D-195: forma de entrega', () => {
  it('el delivery suma lo que cuesta en la tienda, sin descuentos, y no lo que diga la app (RN-07)', async () => {
    const { pedido } = await pedir(['2037'], 2, undefined, { tipo: 'DELIVERY', direccion: ' Calle  Olmedo 12 ', costo: '0.01' });
    expect(pedido.entrega).toMatchObject({ tipo: 'DELIVERY', direccion: 'Calle Olmedo 12', ubicacionPorWhatsapp: false });
    expect(pedido.costoEnvio.aTexto()).toBe('1.50');
    expect(pedido.descuentoPromociones.aTexto()).not.toBe('0.00');
    expect(pedido.total.aTexto()).toBe(
      pedido.subtotal.restarHastaCero(pedido.descuentoPromociones).sumar(Dinero.desdeTexto('1.50')).aTexto(),
    );
  });

  it('sin dirección vale si envía la ubicación por WhatsApp', async () => {
    const entrega = { tipo: 'DELIVERY', direccion: '', ubicacionPorWhatsapp: true };
    expect((await pedir(['2037'], 1, undefined, entrega)).pedido.entrega).toMatchObject({ direccion: null, ubicacionPorWhatsapp: true });
    await expect(pedir(['2037'], 1, undefined, { ...entrega, ubicacionPorWhatsapp: false })).rejects.toMatchObject({
      codigo: 'DATOS_INVALIDOS',
    });
  });

  it('retirar y encomienda no cambian el total; el transporte es opcional', async () => {
    const retiro = (await pedir(['2037'], 1, undefined, { tipo: 'RETIRO', direccion: 'sobra' })).pedido;
    expect(retiro.entrega?.direccion).toBeNull();
    const encomienda = (await pedir(['2037'], 1, undefined, { tipo: 'ENCOMIENDA', destino: 'Loja' })).pedido;
    expect(encomienda.entrega).toMatchObject({ destino: 'Loja', transporte: null, costoEncomienda: null });
    for (const pedido of [retiro, encomienda]) expect(pedido.total.aTexto()).toBe('26.00');
    await expect(pedir(['2037'], 1, undefined, { tipo: 'ENCOMIENDA' })).rejects.toMatchObject({ codigo: 'DATOS_INVALIDOS' });
  });

  it('para otra persona, el delivery es solo dentro de la ciudad del Vendedor', async () => {
    const entrega = { tipo: 'DELIVERY', ubicacionPorWhatsapp: true };
    expect((await pedir(['2037'], 1, ana('portoviéjo'), entrega)).pedido.costoEnvio.aTexto()).toBe('1.50');
    await expect(pedir(['2037'], 1, ana('Quito'), entrega)).rejects.toMatchObject({ codigo: 'DATOS_INVALIDOS' });
  });

  it('una app anterior no la envía y el pedido entra igual; un tipo desconocido falla', async () => {
    const { pedido } = await pedir(['2037']);
    expect([pedido.entrega, pedido.total.aTexto()]).toEqual([null, '26.00']);
    await expect(pedir(['2037'], 1, undefined, { tipo: 'DRON' })).rejects.toMatchObject({ codigo: 'DATOS_INVALIDOS' });
  });

  it('D-197: el costo de la encomienda se anota aparte y no entra en el total', async () => {
    const { pedido } = await pedir(['2037'], 1, undefined, { tipo: 'ENCOMIENDA', destino: 'Loja' });
    const ahora = new Date('2026-12-22T00:00:00Z');
    const anotado = pedido.conCostoEncomienda(validarCostoEncomienda('4.5'), ahora);
    expect([anotado.entrega?.costoEncomienda?.aTexto(), anotado.total.aTexto()]).toEqual(['4.50', '26.00']);
    expect(anotado.conCostoEncomienda(validarCostoEncomienda(null), ahora).entrega?.costoEncomienda).toBeNull();
    const cancelado = pedido.cancelar('CLIENTE', null, ahora);
    expect(() => cancelado.conCostoEncomienda(null, ahora)).toThrow('no puede pasar a ese estado');
    const retiro = (await pedir(['2037'], 1, undefined, { tipo: 'RETIRO' })).pedido;
    expect(() => retiro.conCostoEncomienda(null, ahora)).toThrow('no va por encomienda');
    for (const costo of ['0', '-1', '1000', '', 4]) expect(() => validarCostoEncomienda(costo)).toThrow(MENSAJE_COSTO_ENCOMIENDA);
  });
});
