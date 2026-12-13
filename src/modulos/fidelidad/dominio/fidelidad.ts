import { errorDeCampo } from '../../../compartido/dominio/error-campo.js';
import { ErrorDominio } from '../../../compartido/dominio/errores.js';

/**
 * Programa de fidelidad (FID, D-97 a D-102 y D-126 a D-129). TypeScript puro.
 *
 * - Una ficha por pedido entregado (D-98); con 5, un premio (D-99), uno a la vez.
 * - Con un premio sin usar, las fichas siguen sumando para el álbum siguiente, hasta 5 (D-127).
 * - El premio se reserva al crear el pedido, vuelve si el pedido se cancela y queda usado cuando el
 *   pedido se entrega (D-99, D-100).
 * - Apagado, no se ganan fichas ni se usa el premio; lo ganado se conserva (D-128).
 */

export const FICHAS_POR_PREMIO = 5;

export const ESTADOS_PREMIO = ['DISPONIBLE', 'RESERVADO', 'USADO'] as const;
export type EstadoPremio = (typeof ESTADOS_PREMIO)[number];

export interface Premio {
  readonly id: string;
  readonly idCliente: string;
  readonly idVendedor: string;
  readonly estado: EstadoPremio;
  /** Pedido que lo reservó o lo usó; `null` mientras está disponible. */
  readonly idPedido: string | null;
  readonly creadoEn: Date;
  readonly actualizadoEn: Date;
}

/** D-127: hay lugar para otra ficha mientras el álbum (actual o siguiente) no esté lleno. */
export function puedeSumarFicha(fichasLibres: number): boolean {
  return fichasLibres < FICHAS_POR_PREMIO;
}

/** D-99: con el álbum lleno y sin otro premio pendiente, se gana el premio. */
export function ganaPremio(fichasLibres: number, premioPendiente: Premio | null): boolean {
  return premioPendiente === null && fichasLibres >= FICHAS_POR_PREMIO;
}

export function reservar(premio: Premio, idPedido: string, ahora: Date): Premio {
  if (premio.estado !== 'DISPONIBLE') {
    throw new Error('Solo se reserva un premio disponible.');
  }
  return { ...premio, estado: 'RESERVADO', idPedido, actualizadoEn: ahora };
}

/** El pedido que lo reservó se canceló: el premio vuelve al Cliente (D-100). */
export function devolver(premio: Premio, ahora: Date): Premio {
  return premio.estado === 'RESERVADO' ? { ...premio, estado: 'DISPONIBLE', idPedido: null, actualizadoEn: ahora } : premio;
}

/** El pedido que lo reservó se entregó: el premio queda usado y el álbum se reinicia (D-99). */
export function usar(premio: Premio, ahora: Date): Premio {
  return premio.estado === 'RESERVADO' ? { ...premio, estado: 'USADO', actualizadoEn: ahora } : premio;
}

export const MENSAJE_ACTIVO = 'activo debe ser verdadero o falso.';

export function validarActivo(valor: unknown): boolean {
  if (typeof valor !== 'boolean') {
    throw errorDeCampo('activo', MENSAJE_ACTIVO);
  }
  return valor;
}

/** No hay Vendedor: no hay tienda ni programa que consultar. */
export class TiendaSinVendedorError extends ErrorDominio {
  readonly categoria = 'NO_ENCONTRADO';

  constructor() {
    super('TIENDA_NO_CONFIGURADA', 'La tienda todavía no está configurada.');
  }
}
