import { describe, expect, it } from 'vitest';
import type { RegistrarActividad, ServicioAuditoria } from '../../auditoria/index.js';
import { FICHAS_POR_PREMIO, type Premio } from '../dominio/fidelidad.js';
import { FidelidadCasoUso } from './casos-uso/fidelidad.caso-uso.js';
import { FidelidadServicio } from './fidelidad.servicio.js';
import type { FichaNueva, FidelidadRepositorio } from './puertos/fidelidad.puertos.js';

const CLIENTE = 'c0000000-0000-4000-8000-000000000001';
const VENDEDOR = 'v0000000-0000-4000-8000-000000000001';
const AHORA = new Date('2026-12-12T15:00:00.000Z');

/** Mismas reglas que las tablas: una ficha por pedido y un premio no usado por Cliente y Vendedor. */
class FidelidadEnMemoria implements FidelidadRepositorio {
  activo = new Map<string, boolean>();
  fichas: (FichaNueva & { idPremio: string | null })[] = [];
  premios: Premio[] = [];

  async programaActivo(idVendedor: string): Promise<boolean> {
    return this.activo.get(idVendedor) ?? true;
  }
  async guardarPrograma(idVendedor: string, activo: boolean): Promise<void> {
    this.activo.set(idVendedor, activo);
  }
  async contarFichasLibres(idCliente: string, idVendedor: string): Promise<number> {
    return this.fichas.filter((f) => f.idCliente === idCliente && f.idVendedor === idVendedor && f.idPremio === null).length;
  }
  async agregarFicha(ficha: FichaNueva): Promise<boolean> {
    if (this.fichas.some((f) => f.idPedido === ficha.idPedido)) return false;
    this.fichas.push({ ...ficha, idPremio: null });
    return true;
  }
  async premioPendiente(idCliente: string, idVendedor: string): Promise<Premio | null> {
    return this.premios.find((p) => p.idCliente === idCliente && p.idVendedor === idVendedor && p.estado !== 'USADO') ?? null;
  }
  async premioDePedido(idPedido: string): Promise<Premio | null> {
    return this.premios.find((p) => p.idPedido === idPedido) ?? null;
  }
  async crearPremio(premio: Premio): Promise<void> {
    if (await this.premioPendiente(premio.idCliente, premio.idVendedor)) throw new Error('uq_fidelidad_premios_pendiente');
    this.premios.push(premio);
    this.fichas
      .filter((f) => f.idCliente === premio.idCliente && f.idPremio === null)
      .slice(0, FICHAS_POR_PREMIO)
      .forEach((f) => (f.idPremio = premio.id));
  }
  async actualizarPremio(premio: Premio): Promise<void> {
    this.premios = this.premios.map((p) => (p.id === premio.id && p.estado !== 'USADO' ? premio : p));
  }
}

function crear() {
  const repo = new FidelidadEnMemoria();
  let n = 0;
  const servicio = new FidelidadServicio(repo, { generar: () => `id-${++n}` });
  const registradas: RegistrarActividad[] = [];
  const auditoria = {
    registrar: async (a: RegistrarActividad) => void registradas.push(a),
    registrarSinInterrumpir: async () => undefined,
  } as unknown as ServicioAuditoria;
  const casoUso = new FidelidadCasoUso(
    repo,
    { idVendedor: async () => VENDEDOR },
    { ahora: () => AHORA },
    { ejecutar: (trabajo) => trabajo() },
    auditoria,
  );
  const entregar = async (...pedidos: string[]) => {
    for (const p of pedidos) await servicio.alEntregar(CLIENTE, VENDEDOR, p, AHORA);
  };
  return { repo, servicio, casoUso, registradas, entregar };
}

describe('Programa de fidelidad (FID, D-97 a D-102, D-126 a D-129)', () => {
  it('D-98/D-99: cada pedido entregado da una ficha; con 5 se gana un premio', async () => {
    const { casoUso, entregar } = crear();
    await entregar('p1', 'p2', 'p3', 'p4');
    expect(await casoUso.consultar(CLIENTE)).toEqual({ activo: true, fichasPorPremio: 5, fichas: 4, premio: null });

    await entregar('p5');
    expect(await casoUso.consultar(CLIENTE)).toMatchObject({ fichas: 0, premio: { estado: 'DISPONIBLE', pedidoId: null } });
  });

  it('el mismo pedido entregado dos veces no da dos fichas', async () => {
    const { casoUso, entregar } = crear();
    await entregar('p1', 'p1');
    expect((await casoUso.consultar(CLIENTE)).fichas).toBe(1);
  });

  it('D-127: con un premio guardado las fichas siguen sumando, hasta 5, para el álbum siguiente', async () => {
    const { casoUso, entregar, repo } = crear();
    await entregar('p1', 'p2', 'p3', 'p4', 'p5'); // premio
    await entregar('p6', 'p7', 'p8', 'p9', 'p10', 'p11', 'p12'); // 7 más, solo caben 5
    expect(await casoUso.consultar(CLIENTE)).toMatchObject({ fichas: 5, premio: { estado: 'DISPONIBLE' } });
    expect(repo.premios).toHaveLength(1);
  });

  it('D-99/D-100: el premio se reserva al pedir, vuelve si se cancela y se usa al entregar', async () => {
    const { servicio, casoUso, entregar } = crear();
    await entregar('p1', 'p2', 'p3', 'p4', 'p5');

    expect(await servicio.reservarPremio(CLIENTE, VENDEDOR, 'p6', AHORA)).toBe('id-6');
    expect((await casoUso.consultar(CLIENTE)).premio).toEqual({ estado: 'RESERVADO', pedidoId: 'p6' });
    // Uno a la vez: otro pedido no puede reservarlo.
    expect(await servicio.reservarPremio(CLIENTE, VENDEDOR, 'p7', AHORA)).toBeNull();

    await servicio.devolverPremio('p6', AHORA);
    expect((await casoUso.consultar(CLIENTE)).premio).toEqual({ estado: 'DISPONIBLE', pedidoId: null });

    await servicio.reservarPremio(CLIENTE, VENDEDOR, 'p7', AHORA);
    await entregar('p7');
    // Usado: el álbum se reinicia; el pedido p7 cuenta como la primera ficha del nuevo.
    expect(await casoUso.consultar(CLIENTE)).toMatchObject({ fichas: 1, premio: null });
  });

  it('D-127: al usar el premio con 5 fichas guardadas se gana el siguiente en ese momento', async () => {
    const { servicio, casoUso, entregar } = crear();
    await entregar('p1', 'p2', 'p3', 'p4', 'p5');
    await entregar('p6', 'p7', 'p8', 'p9');
    await servicio.reservarPremio(CLIENTE, VENDEDOR, 'p10', AHORA);
    await entregar('p10'); // 5.ª ficha guardada y premio usado → premio nuevo
    expect(await casoUso.consultar(CLIENTE)).toMatchObject({ fichas: 0, premio: { estado: 'DISPONIBLE' } });
  });

  it('D-128: apagado no da fichas ni deja usar el premio; lo ganado se conserva', async () => {
    const { servicio, casoUso, entregar, registradas } = crear();
    await entregar('p1', 'p2', 'p3', 'p4', 'p5', 'p6');
    expect(await casoUso.cambiarPrograma(VENDEDOR, false)).toBe(false);
    await entregar('p7');
    expect(await servicio.reservarPremio(CLIENTE, VENDEDOR, 'p8', AHORA)).toBeNull();
    expect(await casoUso.consultar(CLIENTE)).toMatchObject({ activo: false, fichas: 1, premio: { estado: 'DISPONIBLE' } });

    await casoUso.cambiarPrograma(VENDEDOR, true);
    expect(await servicio.reservarPremio(CLIENTE, VENDEDOR, 'p8', AHORA)).not.toBeNull();
    expect(registradas.map((r) => [r.accion, r.detalle])).toEqual([
      ['PROGRAMA_FIDELIDAD_CAMBIADO', { activo: false }],
      ['PROGRAMA_FIDELIDAD_CAMBIADO', { activo: true }],
    ]);
  });

  it('D-128: un premio reservado antes de apagar se usa igual al entregar ese pedido', async () => {
    const { servicio, casoUso, entregar } = crear();
    await entregar('p1', 'p2', 'p3', 'p4', 'p5');
    await servicio.reservarPremio(CLIENTE, VENDEDOR, 'p6', AHORA);
    await casoUso.cambiarPrograma(VENDEDOR, false);
    await entregar('p6');
    expect(await casoUso.consultar(CLIENTE)).toMatchObject({ fichas: 0, premio: null });
  });

  it('valida el interruptor y exige una tienda configurada', async () => {
    const { casoUso, repo } = crear();
    await expect(casoUso.cambiarPrograma(VENDEDOR, 'no')).rejects.toMatchObject({ codigo: 'DATOS_INVALIDOS' });
    const sinTienda = new FidelidadCasoUso(
      repo,
      { idVendedor: async () => null },
      { ahora: () => AHORA },
      { ejecutar: (trabajo) => trabajo() },
      {} as ServicioAuditoria,
    );
    await expect(sinTienda.consultar(CLIENTE)).rejects.toMatchObject({ codigo: 'TIENDA_NO_CONFIGURADA' });
  });
});
