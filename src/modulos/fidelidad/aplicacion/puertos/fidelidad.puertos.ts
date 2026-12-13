import type { Premio } from '../../dominio/fidelidad.js';

export interface FichaNueva {
  readonly id: string;
  readonly idCliente: string;
  readonly idVendedor: string;
  readonly idPedido: string;
  readonly creadoEn: Date;
}

/** Fichas, premios e interruptor del programa (tablas `fidelidad_*`, migración CrearProgramaFidelidad). */
export interface FidelidadRepositorio {
  /** D-129: sin fila, el programa está encendido. */
  programaActivo(idVendedor: string): Promise<boolean>;
  guardarPrograma(idVendedor: string, activo: boolean, ahora: Date): Promise<void>;
  /** Fichas que todavía no se canjearon por un premio. */
  contarFichasLibres(idCliente: string, idVendedor: string): Promise<number>;
  /** Una ficha por pedido: `false` si ese pedido ya tenía su ficha. */
  agregarFicha(ficha: FichaNueva): Promise<boolean>;
  /** El premio no usado (disponible o reservado), bloqueado hasta el fin de la transacción. */
  premioPendiente(idCliente: string, idVendedor: string): Promise<Premio | null>;
  premioDePedido(idPedido: string): Promise<Premio | null>;
  /** Crea el premio y le asigna las `FICHAS_POR_PREMIO` fichas libres más antiguas. */
  crearPremio(premio: Premio): Promise<void>;
  actualizarPremio(premio: Premio): Promise<void>;
}

export const FIDELIDAD_REPOSITORIO = Symbol('FIDELIDAD_REPOSITORIO');

/** El único Vendedor de la tienda (módulo usuarios). */
export interface TiendaParaFidelidad {
  idVendedor(): Promise<string | null>;
}

export const TIENDA_PARA_FIDELIDAD = Symbol('TIENDA_PARA_FIDELIDAD');
