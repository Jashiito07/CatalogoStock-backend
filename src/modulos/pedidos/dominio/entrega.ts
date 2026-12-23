import { Dinero } from '../../../compartido/dominio/dinero.js';
import { errorDeCampo } from '../../../compartido/dominio/error-campo.js';

/**
 * D-195: cómo recibe el Cliente su pedido. `RETIRO` no cuesta; `DELIVERY` (dentro de la ciudad del Vendedor)
 * suma su costo al total; `ENCOMIENDA` (otra ciudad) se paga aparte y no entra en el total (D-197).
 */
export const TIPOS_ENTREGA = ['RETIRO', 'DELIVERY', 'ENCOMIENDA'] as const;
export type TipoEntrega = (typeof TIPOS_ENTREGA)[number];

export interface Entrega {
  readonly tipo: TipoEntrega;
  /** Delivery: dirección escrita, o `null` si la manda por WhatsApp. */
  readonly direccion: string | null;
  /** Delivery: el Cliente enviará su ubicación por WhatsApp. */
  readonly ubicacionPorWhatsapp: boolean;
  /** Encomienda: ciudad o lugar de destino. */
  readonly destino: string | null;
  /** Encomienda: transporte preferido; `null` si le sirve cualquiera que llegue. */
  readonly transporte: string | null;
  /** Delivery: lo que costaba al crear el pedido; 0 en los demás. */
  readonly costo: Dinero;
  /** Encomienda: lo que el Vendedor anotó que cuesta; solo informativo, no entra en el total. */
  readonly costoEncomienda: Dinero | null;
}

/** Lo que elige el Cliente; el costo lo pone siempre el servidor (RN-07). */
export type EntregaElegida = Omit<Entrega, 'costo' | 'costoEncomienda'>;

export const DIRECCION_MAXIMA = 200;
export const DESTINO_MAXIMO = 80;
export const TRANSPORTE_MAXIMO = 80;

export const MENSAJE_ENTREGA = 'Elige cómo recibes tu pedido: retiro, delivery o encomienda.';
export const MENSAJE_DIRECCION =
  `Escribe la dirección para el delivery (de 5 a ${DIRECCION_MAXIMA} caracteres) o elige enviar tu ubicación por WhatsApp.`;
export const MENSAJE_DESTINO = `Escribe la ciudad de destino de la encomienda (de 2 a ${DESTINO_MAXIMO} caracteres).`;
export const MENSAJE_TRANSPORTE = `El transporte puede tener de 2 a ${TRANSPORTE_MAXIMO} caracteres.`;
export const MENSAJE_COSTO_ENCOMIENDA = 'Escribe el costo de la encomienda, por ejemplo 4.50 (de 0.01 a 999.99).';

function textoOpcional(entrada: unknown, minimo: number, maximo: number, campo: string, mensaje: string): string | null {
  if (entrada === undefined || entrada === null) return null;
  if (typeof entrada !== 'string') throw errorDeCampo(campo, mensaje);
  const limpio = entrada.trim().replace(/\s+/g, ' ');
  if (limpio === '') return null;
  const largo = [...limpio].length;
  if (largo < minimo || largo > maximo) throw errorDeCampo(campo, mensaje);
  return limpio;
}

/** Sin dato → `null`: pedido de una app anterior a D-195. Lo que no corresponde al tipo elegido se descarta. */
export function validarEntrega(entrada: unknown): EntregaElegida | null {
  if (entrada === undefined || entrada === null) return null;
  const datos = (typeof entrada === 'object' ? entrada : {}) as Record<string, unknown>;
  const tipo = TIPOS_ENTREGA.find((t) => t === datos['tipo']);
  if (tipo === undefined) throw errorDeCampo('entrega.tipo', MENSAJE_ENTREGA);
  const vacia = { tipo, direccion: null, ubicacionPorWhatsapp: false, destino: null, transporte: null };
  if (tipo === 'DELIVERY') {
    const direccion = textoOpcional(datos['direccion'], 5, DIRECCION_MAXIMA, 'entrega.direccion', MENSAJE_DIRECCION);
    const ubicacionPorWhatsapp = datos['ubicacionPorWhatsapp'] === true;
    if (direccion === null && !ubicacionPorWhatsapp) throw errorDeCampo('entrega.direccion', MENSAJE_DIRECCION);
    return { ...vacia, direccion, ubicacionPorWhatsapp };
  }
  if (tipo === 'ENCOMIENDA') {
    const destino = textoOpcional(datos['destino'], 2, DESTINO_MAXIMO, 'entrega.destino', MENSAJE_DESTINO);
    if (destino === null) throw errorDeCampo('entrega.destino', MENSAJE_DESTINO);
    return {
      ...vacia,
      destino,
      transporte: textoOpcional(datos['transporte'], 2, TRANSPORTE_MAXIMO, 'entrega.transporte', MENSAJE_TRANSPORTE),
    };
  }
  return vacia;
}

/** D-197: `null` borra lo anotado. */
export function validarCostoEncomienda(entrada: unknown): Dinero | null {
  if (entrada === null) return null;
  const texto = typeof entrada === 'string' ? entrada.trim() : '';
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(texto)) throw errorDeCampo('costo', MENSAJE_COSTO_ENCOMIENDA);
  const costo = Dinero.desdeTexto(texto);
  if (costo.esIgualA(Dinero.CERO)) throw errorDeCampo('costo', MENSAJE_COSTO_ENCOMIENDA);
  return costo;
}

const clave = (texto: string): string =>
  texto.normalize('NFD').replace(/\p{M}/gu, '').trim().replace(/\s+/g, ' ').toLowerCase();

/** «Portoviejo» y « portoviéjo » son la misma ciudad. */
export function mismaCiudad(una: string, otra: string): boolean {
  return clave(una) === clave(otra);
}
