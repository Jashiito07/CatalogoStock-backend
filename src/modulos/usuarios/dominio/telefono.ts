import { errorDeCampo } from './error-campo.js';

export const MENSAJE_TELEFONO_INVALIDO =
  'Escribe un celular válido: 0991234567 si es de Ecuador o, si es de otro país, con el signo + y su código, por ejemplo +34612345678.';

/** Celular nacional: `09` seguido de 8 dígitos (9 dígitos en total). */
const FORMATO_NACIONAL = /^09(\d{8})$/;

/** Celular internacional E.164 de Ecuador: `+5939` seguido de 8 dígitos. */
const FORMATO_E164 = /^\+5939(\d{8})$/;

/** Número de otro país en E.164: `+`, código del país y número (de 8 a 15 dígitos en total). */
const FORMATO_OTRO_PAIS = /^\+(?!593)[1-9]\d{7,14}$/;

/** Teléfono anonimizado de una cuenta eliminada (RF-USU-06): `+000` y 9 dígitos. */
const FORMATO_ANONIMO = /^\+000\d{9}$/;

/** Separadores que se ignoran al leer el número. */
const SEPARADORES = /[\s-]/g;

/**
 * Objeto de valor del teléfono (D-14; D-184: también de otros países).
 *
 * Acepta un celular de Ecuador (`09XXXXXXXX` o `+5939XXXXXXXX`) o un número de otro país con su código
 * (`+34…` o `0034…`), ignorando espacios y guiones, y se guarda siempre en formato E.164, listo para
 * WhatsApp (RF-WAP-03). De Ecuador rechaza los teléfonos fijos.
 */
export class Telefono {
  private constructor(readonly valor: string) {}

  static crear(entrada: unknown): Telefono {
    if (typeof entrada !== 'string') {
      throw errorDeCampo('telefono', MENSAJE_TELEFONO_INVALIDO);
    }
    const limpio = entrada.replace(SEPARADORES, '').replace(/^00(?=[1-9])/, '+');
    const nacional = FORMATO_NACIONAL.exec(limpio);
    if (nacional) {
      return new Telefono(`+5939${nacional[1]}`);
    }
    const internacional = FORMATO_E164.exec(limpio);
    if (internacional) {
      return new Telefono(`+5939${internacional[1]}`);
    }
    if (FORMATO_OTRO_PAIS.test(limpio)) {
      return new Telefono(limpio);
    }
    throw errorDeCampo('telefono', MENSAJE_TELEFONO_INVALIDO);
  }

  esDeEcuador(): boolean {
    return FORMATO_E164.test(this.valor);
  }

  /**
   * Valor no entregable de una cuenta eliminada (RF-USU-06): `+000` y 10
   * dígitos. No es un celular de Ecuador válido; solo lo producen la
   * eliminación de la cuenta y la lectura de una cuenta ya eliminada.
   */
  static deCuentaEliminada(entrada: string): Telefono {
    if (!FORMATO_ANONIMO.test(entrada)) {
      throw errorDeCampo('telefono', MENSAJE_TELEFONO_INVALIDO);
    }
    return new Telefono(entrada);
  }

  esIgualA(otro: Telefono): boolean {
    return this.valor === otro.valor;
  }

  toString(): string {
    return this.valor;
  }

  toJSON(): string {
    return this.valor;
  }
}
