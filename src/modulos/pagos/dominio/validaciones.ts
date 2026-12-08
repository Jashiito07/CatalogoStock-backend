import { errorDeCampo } from '../../../compartido/dominio/error-campo.js';

const FORMATO_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const MENSAJE_ID_CAMBIO = 'Envía el identificador del cambio (UUID) generado en el celular.';

/** RNF-07: cada cambio del celular lleva su UUID; reenviarlo no repite la operación. */
export function validarIdCambio(entrada: unknown): string {
  if (typeof entrada !== 'string' || !FORMATO_UUID.test(entrada)) {
    throw errorDeCampo('idCambio', MENSAJE_ID_CAMBIO);
  }
  return entrada.toLowerCase();
}
