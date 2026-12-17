import { errorDeCampo } from './error-campo.js';

/** D-85: texto que la app muestra junto a la casilla y mensaje si falta. */
export const TEXTO_DECLARACION_MAYORIA_EDAD =
  'Declaro que soy mayor de 18 años y que mis datos son verdaderos.';
export const MENSAJE_DECLARACION_MAYORIA_EDAD =
  'Confirma que eres mayor de 18 años y que tus datos son verdaderos.';

/**
 * D-85: la declaración de mayoría de edad es obligatoria al crear la cuenta
 * (además de la fecha de nacimiento, D-72). Solo vale `true`.
 */
export function validarDeclaracionMayoriaEdad(valor: unknown): true {
  if (valor !== true) {
    throw errorDeCampo('declaraMayorEdad', MENSAJE_DECLARACION_MAYORIA_EDAD);
  }
  return true;
}
