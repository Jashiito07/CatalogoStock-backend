import type { Dinero } from '../../../compartido/dominio/dinero.js';
import type { CodigoParaPedido } from './puertos/pedidos.puertos.js';

/** D-111: dos códigos forman un SET de combinación (mismo grupo y partes distintas). */
function formanSet(a: CodigoParaPedido, b: CodigoParaPedido): boolean {
  return (
    a.combinacion !== null &&
    b.combinacion !== null &&
    a.combinacion.grupo === b.combinacion.grupo &&
    a.combinacion.parte !== b.combinacion.parte
  );
}

/**
 * D-171: el 1.º y el 2.º de una oferta «2 X 1» (se pueden repetir). Solo se combinan productos de la
 * misma oferta: la misma página del catálogo y el mismo precio. Se cobra ese precio una sola vez.
 */
function formanDosPorUno(a: CodigoParaPedido, b: CodigoParaPedido): boolean {
  return (
    a.dosPorUno &&
    b.dosPorUno &&
    a.combinacion === null &&
    b.combinacion === null &&
    a.pagina === b.pagina &&
    a.precio.esIgualA(b.precio)
  );
}

/** Nombre de la línea: «2x1: Mango + Berry», «Set: A + B» o el del producto. */
function nombreDeLinea(codigos: readonly CodigoParaPedido[]): string {
  const nombres = codigos.map((c) => c.nombre).join(' + ');
  if (codigos.length < 2) return nombres;
  return codigos[0]?.combinacion === null ? `2x1: ${nombres}` : `Set: ${nombres}`;
}

/** Lo que el servidor copia en una línea por encargo (RN-07). */
export interface EncargoResuelto {
  nombre: string;
  /** D-182: lo que trae gratis según la revista. */
  regalo: string | null;
  precio: Dinero;
  /** D-137: oferta 2x1 o SET de combinación (promoción del 2 %, D-173). */
  esOfertaRevista: boolean;
}

/** `null` si falta algún código o si dos códigos no forman un SET ni una oferta 2x1 (D-111, D-114, D-171). */
export function resolverEncargo(
  pedidos: readonly string[],
  encontrados: readonly CodigoParaPedido[],
): EncargoResuelto | null {
  const [primero, segundo] = encontrados;
  if (primero === undefined || encontrados.length !== pedidos.length) {
    return null;
  }
  const valido =
    segundo === undefined
      ? primero.combinacion === null
      : formanSet(primero, segundo) || formanDosPorUno(primero, segundo);
  if (!valido) {
    return null;
  }
  const ordenados = segundo !== undefined && primero.combinacion?.parte === 2 ? [segundo, primero] : encontrados;
  return {
    nombre: nombreDeLinea(ordenados),
    regalo: ordenados.flatMap((c) => c.regalo ?? []).join(' + ').slice(0, 200) || null,
    precio: primero.precio,
    esOfertaRevista: ordenados.length > 1 || ordenados.some((c) => c.dosPorUno),
  };
}
