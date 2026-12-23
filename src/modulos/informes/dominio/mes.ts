import { errorDeCampo } from '../../../compartido/dominio/error-campo.js';

export const MENSAJE_MES = 'Elige un mes válido, por ejemplo 2026-12, que no sea futuro.';

const FORMATO_MES = /^(20\d{2})-(0[1-9]|1[0-2])$/;
/** Ecuador continental: UTC-5 todo el año. */
const DESFASE_HORAS = 5;

/** Un mes del calendario de Ecuador («2026-12»). */
export class Mes {
  private constructor(
    private readonly anio: number,
    private readonly numero: number,
  ) {}

  /** El mes al que pertenece ese instante en Ecuador: el 1 a las 03:00 UTC todavía es el mes anterior. */
  static de(instante: Date): Mes {
    const local = new Date(instante.getTime() - DESFASE_HORAS * 3_600_000);
    return new Mes(local.getUTCFullYear(), local.getUTCMonth() + 1);
  }

  /** Sin dato, el mes actual. Uno futuro no se admite. */
  static validar(entrada: unknown, ahora: Date): Mes {
    const actual = Mes.de(ahora);
    if (entrada === undefined) return actual;
    const partes = typeof entrada === 'string' ? FORMATO_MES.exec(entrada) : null;
    if (partes === null) throw errorDeCampo('mes', MENSAJE_MES);
    const mes = new Mes(Number(partes[1]), Number(partes[2]));
    if (mes.aTexto() > actual.aTexto()) throw errorDeCampo('mes', MENSAJE_MES);
    return mes;
  }

  anterior(): Mes {
    return this.numero === 1 ? new Mes(this.anio - 1, 12) : new Mes(this.anio, this.numero - 1);
  }

  /** Primer instante del mes. */
  get desde(): Date {
    return new Date(Date.UTC(this.anio, this.numero - 1, 1, DESFASE_HORAS));
  }

  /** Primer instante del mes siguiente (no incluido). */
  get hasta(): Date {
    return new Date(Date.UTC(this.anio, this.numero, 1, DESFASE_HORAS));
  }

  aTexto(): string {
    return `${this.anio}-${String(this.numero).padStart(2, '0')}`;
  }
}
