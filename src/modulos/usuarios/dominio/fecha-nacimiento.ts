import { errorDeCampo } from './error-campo.js';

export const EDAD_MINIMA = 18;
export const EDAD_MAXIMA = 120;

export const MENSAJE_FECHA_NACIMIENTO_OBLIGATORIA =
  'Ingresa tu fecha de nacimiento.';
export const MENSAJE_FECHA_NACIMIENTO_INVALIDA =
  'Ingresa una fecha de nacimiento válida.';
export const MENSAJE_MENOR_DE_EDAD =
  'Debes ser mayor de 18 años para crear una cuenta.';

/** Ecuador continental: UTC−5 todo el año (sin horario de verano). */
const DESFASE_ECUADOR_MS = -5 * 60 * 60 * 1000;

const FORMATO = /^(\d{4})-(\d{2})-(\d{2})$/;

interface FechaCivil {
  anio: number;
  mes: number;
  dia: number;
}

/** Fecha del calendario en Ecuador para un instante. */
export function fechaEnEcuador(instante: Date): FechaCivil {
  const local = new Date(instante.getTime() + DESFASE_ECUADOR_MS);
  return {
    anio: local.getUTCFullYear(),
    mes: local.getUTCMonth() + 1,
    dia: local.getUTCDate(),
  };
}

function edadCumplida(nacimiento: FechaCivil, hoy: FechaCivil): number {
  const cumplioEsteAnio =
    hoy.mes > nacimiento.mes ||
    (hoy.mes === nacimiento.mes && hoy.dia >= nacimiento.dia);
  return hoy.anio - nacimiento.anio - (cumplioEsteAnio ? 0 : 1);
}

function compara(a: FechaCivil, b: FechaCivil): number {
  return a.anio - b.anio || a.mes - b.mes || a.dia - b.dia;
}

/**
 * Fecha de nacimiento del Cliente (D-72). TypeScript puro.
 *
 * - Formato `AAAA-MM-DD` y una fecha que exista (no `2001-02-30`).
 * - No futura y de 120 años como máximo.
 * - Mayor de edad: 18 años cumplidos en la fecha de Ecuador (un 29 de febrero
 *   cumple el 1 de marzo en los años no bisiestos).
 */
export class FechaNacimiento {
  private constructor(readonly valor: string) {}

  static crear(entrada: unknown, ahora: Date): FechaNacimiento {
    const fecha = FechaNacimiento.leer(entrada);
    const hoy = fechaEnEcuador(ahora);
    if (compara(fecha, hoy) > 0 || edadCumplida(fecha, hoy) > EDAD_MAXIMA) {
      throw errorDeCampo('fechaNacimiento', MENSAJE_FECHA_NACIMIENTO_INVALIDA);
    }
    if (edadCumplida(fecha, hoy) < EDAD_MINIMA) {
      throw errorDeCampo('fechaNacimiento', MENSAJE_MENOR_DE_EDAD);
    }
    return new FechaNacimiento((entrada as string).trim());
  }

  /** Reconstruye una fecha ya guardada (sin volver a exigir la edad). */
  static deGuardada(valor: string): FechaNacimiento {
    FechaNacimiento.leer(valor);
    return new FechaNacimiento(valor);
  }

  private static leer(entrada: unknown): FechaCivil {
    const partes =
      typeof entrada === 'string' ? FORMATO.exec(entrada.trim()) : null;
    if (partes === null) {
      throw errorDeCampo(
        'fechaNacimiento',
        MENSAJE_FECHA_NACIMIENTO_OBLIGATORIA,
      );
    }
    const fecha = {
      anio: Number(partes[1]),
      mes: Number(partes[2]),
      dia: Number(partes[3]),
    };
    const comprobacion = new Date(
      Date.UTC(fecha.anio, fecha.mes - 1, fecha.dia),
    );
    if (
      comprobacion.getUTCFullYear() !== fecha.anio ||
      comprobacion.getUTCMonth() !== fecha.mes - 1 ||
      comprobacion.getUTCDate() !== fecha.dia
    ) {
      throw errorDeCampo(
        'fechaNacimiento',
        MENSAJE_FECHA_NACIMIENTO_OBLIGATORIA,
      );
    }
    return fecha;
  }

  toString(): string {
    return this.valor;
  }

  toJSON(): string {
    return this.valor;
  }
}
