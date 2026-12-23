import { Dinero } from '../../../compartido/dominio/dinero.js';
import { errorDeCampo } from '../../../compartido/dominio/error-campo.js';
import {
  DevolucionNoPendienteError,
  EfectivoNoCobrableError,
  MetodoDelPagoError,
  PagoYaRevisadoError,
} from './errores-pagos.js';
import type { LecturaComprobante } from './lectura-comprobante.js';

/**
 * Pago de un pedido (F7, contrato pagos.md; RF-PAG-03 a RF-PAG-06, D-121 a D-123). TypeScript
 * puro. **Un comprobante nunca confirma un pago (RN-01):** un pago nace `EN_REVISION` y solo el
 * Vendedor lo confirma o lo rechaza (RN-02). Cada reintento (PA-05) es un pago nuevo.
 */
/**
 * D-191: `EFECTIVO` se paga al recibir el pedido; no lleva comprobante ni referencia.
 * D-196: `MIXTO` es una transferencia con comprobante por una parte y el resto en efectivo al recibir.
 */
export const METODOS_PAGO = ['TRANSFERENCIA', 'EFECTIVO', 'MIXTO'] as const;
export type MetodoPago = (typeof METODOS_PAGO)[number];

export const ESTADOS_PAGO = ['EN_REVISION', 'CONFIRMADO', 'RECHAZADO'] as const;
export type EstadoPago = (typeof ESTADOS_PAGO)[number];

/**
 * D-189: qué pasó con el dinero de un pedido cancelado. El Vendedor devuelve fuera de la app (PA-04) y
 * aquí solo deja constancia: `DEVUELTO`, o `SIN_DINERO` si la transferencia nunca llegó.
 */
export type Devolucion = 'PENDIENTE' | ResultadoDevolucion;
export const RESULTADOS_DEVOLUCION = ['DEVUELTO', 'SIN_DINERO'] as const;
export type ResultadoDevolucion = (typeof RESULTADOS_DEVOLUCION)[number];

/** PA-13: tipos admitidos según el contenido real del archivo. */
export const TIPOS_COMPROBANTE = ['image/jpeg', 'image/png', 'application/pdf'] as const;
export type TipoComprobante = (typeof TIPOS_COMPROBANTE)[number];

/** PA-13: hasta 5 MB. */
export const TAMANIO_MAXIMO_COMPROBANTE_BYTES = 5 * 1024 * 1024;

export const EXTENSION_COMPROBANTE: Readonly<Record<TipoComprobante, string>> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'application/pdf': 'pdf',
};

/** Nombre en disco: `<uuid>.<jpg|png|pdf>` (sin rutas, sin el nombre que puso el Cliente). */
export const FORMATO_NOMBRE_COMPROBANTE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|pdf)$/;

const FIRMAS: ReadonlyArray<{ tipo: TipoComprobante; firma: readonly number[] }> = [
  { tipo: 'image/jpeg', firma: [0xff, 0xd8, 0xff] },
  { tipo: 'image/png', firma: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] },
  { tipo: 'application/pdf', firma: [0x25, 0x50, 0x44, 0x46, 0x2d] },
];

/** Tipo del comprobante por su firma (no por la extensión ni por lo que diga el celular). */
export function detectarTipoComprobante(contenido: Uint8Array): TipoComprobante | null {
  const encontrado = FIRMAS.find(
    ({ firma }) => contenido.length >= firma.length && firma.every((byte, i) => contenido[i] === byte),
  );
  return encontrado?.tipo ?? null;
}

export interface Comprobante {
  nombreArchivo: string;
  tipo: TipoComprobante;
  tamanioBytes: number;
  /** D-194: SHA-256 del archivo; ausente en los anteriores al 22-12-2026. */
  huella?: string | null;
  /** D-194: qué parece según su texto; ausente mientras no se lea. */
  lectura?: LecturaComprobante | null;
  /** D-194: número del otro pedido en el que ya se usó esta misma imagen. */
  repetidoEn?: number | null;
}

export const MONTO_MAXIMO = Dinero.desdeTexto('99999.99');
export const LARGO_MINIMO_MOTIVO = 3;
export const LARGO_MAXIMO_MOTIVO = 300;

export const MENSAJE_METODO = 'El método de pago debe ser TRANSFERENCIA, EFECTIVO o MIXTO.';
export const MENSAJE_MONTO = 'Escribe el monto transferido, por ejemplo 25.50 (de 0.01 a 99999.99).';
export const MENSAJE_MONTO_MIXTO =
  'Para pagar el resto en efectivo, transfiere menos que el total. Si transfieres todo, elige «Todo por transferencia».';
export const MENSAJE_FECHA = 'Escribe la fecha de la transferencia (AAAA-MM-DD).';
export const MENSAJE_FECHA_FUTURA = 'La fecha de la transferencia no puede ser futura.';
export const MENSAJE_FECHA_ANTERIOR = 'La fecha no puede ser anterior al día en que hiciste el pedido.';
export const MENSAJE_REFERENCIA =
  'El número de referencia lleva de 3 a 40 letras, números, - o /. Si no lo tienes, déjalo vacío.';
export const MENSAJE_MOTIVO = `Escribe el motivo del rechazo (${LARGO_MINIMO_MOTIVO} a ${LARGO_MAXIMO_MOTIVO} caracteres).`;
export const MENSAJE_VERIFICADO =
  'Confirma que revisaste en tu cuenta la acreditación, el monto, la fecha y la referencia, si la hay.';

export const MENSAJE_DEVOLUCION = 'El resultado debe ser DEVUELTO o SIN_DINERO.';
export const MENSAJE_DINERO_CONFIRMADO = 'Ya confirmaste que este dinero llegó: solo puedes marcarlo como devuelto.';
/** Lo ve el Cliente en el historial de su pago. */
export const MOTIVO_SIN_DINERO = 'El pedido se canceló y la transferencia no llegó a la cuenta.';

export function validarResultadoDevolucion(entrada: unknown): ResultadoDevolucion {
  if (typeof entrada !== 'string' || !(RESULTADOS_DEVOLUCION as readonly string[]).includes(entrada)) {
    throw errorDeCampo('resultado', MENSAJE_DEVOLUCION);
  }
  return entrada as ResultadoDevolucion;
}

export function validarMetodo(entrada: unknown): MetodoPago {
  if (typeof entrada !== 'string' || !(METODOS_PAGO as readonly string[]).includes(entrada)) {
    throw errorDeCampo('metodo', MENSAJE_METODO);
  }
  return entrada as MetodoPago;
}

export function validarMonto(entrada: unknown): Dinero {
  if (typeof entrada !== 'string' || !/^\d{1,5}(\.\d{1,2})?$/.test(entrada.trim())) {
    throw errorDeCampo('monto', MENSAJE_MONTO);
  }
  const monto = Dinero.desdeTexto(entrada.trim());
  if (monto.esIgualA(Dinero.CERO) || monto.esMayorQue(MONTO_MAXIMO)) {
    throw errorDeCampo('monto', MENSAJE_MONTO);
  }
  return monto;
}

/** D-196: el servidor calcula el resto en efectivo con su propio total (RN-07); nunca lo envía la app. */
export function restoEnEfectivo(total: Dinero, transferido: Dinero): Dinero {
  if (!transferido.esMenorQue(total)) {
    throw errorDeCampo('monto', MENSAJE_MONTO_MIXTO);
  }
  return total.restarHastaCero(transferido);
}

/** Ecuador continental: UTC−5 todo el año. */
const DESFASE_ECUADOR_MS = -5 * 60 * 60 * 1000;
const DIA_MS = 24 * 60 * 60 * 1000;

/** Días desde 1970-01-01 de la fecha del calendario en Ecuador. */
function diaEnEcuador(instante: Date): number {
  return Math.floor((instante.getTime() + DESFASE_ECUADOR_MS) / DIA_MS);
}

/** `AAAA-MM-DD` del instante en Ecuador. */
export function fechaEnEcuador(instante: Date): string {
  return new Date(instante.getTime() + DESFASE_ECUADOR_MS).toISOString().slice(0, 10);
}

/**
 * `AAAA-MM-DD` real, no futura (hora de Ecuador) y no anterior al día en que se creó el pedido.
 * Devuelve el mismo texto normalizado.
 */
export function validarFechaTransferencia(entrada: unknown, pedidoCreadoEn: Date, ahora: Date): string {
  const partes = typeof entrada === 'string' ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(entrada.trim()) : null;
  if (partes === null) {
    throw errorDeCampo('fecha', MENSAJE_FECHA);
  }
  const [anio, mes, dia] = [partes[1], partes[2], partes[3]].map(Number);
  const fecha = new Date(Date.UTC(anio, mes - 1, dia));
  if (fecha.getUTCFullYear() !== anio || fecha.getUTCMonth() !== mes - 1 || fecha.getUTCDate() !== dia) {
    throw errorDeCampo('fecha', MENSAJE_FECHA);
  }
  const diaFecha = Math.floor(fecha.getTime() / DIA_MS);
  if (diaFecha > diaEnEcuador(ahora)) {
    throw errorDeCampo('fecha', MENSAJE_FECHA_FUTURA);
  }
  if (diaFecha < diaEnEcuador(pedidoCreadoEn)) {
    throw errorDeCampo('fecha', MENSAJE_FECHA_ANTERIOR);
  }
  return `${partes[1]}-${partes[2]}-${partes[3]}`;
}

/** D-193: es opcional; vacía queda en `null` y el Vendedor ve «Sin referencia». */
export function validarReferencia(entrada: unknown): string | null {
  if (entrada === undefined || entrada === null || (typeof entrada === 'string' && entrada.trim() === '')) {
    return null;
  }
  const limpia = typeof entrada === 'string' ? entrada.trim() : '';
  if (!/^[A-Za-z0-9\-/]{3,40}$/.test(limpia)) {
    throw errorDeCampo('referencia', MENSAJE_REFERENCIA);
  }
  return limpia;
}

export function validarMotivoRechazo(entrada: unknown): string {
  const limpio = typeof entrada === 'string' ? entrada.replace(/\s+/g, ' ').trim() : '';
  if (limpio.length < LARGO_MINIMO_MOTIVO || limpio.length > LARGO_MAXIMO_MOTIVO) {
    throw errorDeCampo('motivo', MENSAJE_MOTIVO);
  }
  return limpio;
}

/** RN-02: confirmar exige que el Vendedor declare la verificación en su cuenta. */
export function exigirVerificado(entrada: unknown): void {
  if (entrada !== true) {
    throw errorDeCampo('verificado', MENSAJE_VERIFICADO);
  }
}

export interface DatosPago {
  id: string;
  idPedido: string;
  idCliente: string;
  idVendedor: string;
  /** UUID del celular (RNF-07): reenviarlo devuelve este mismo pago. */
  idCambio: string;
  metodo: MetodoPago;
  estado: EstadoPago;
  /** Lo transferido, o todo el efectivo en `EFECTIVO`. */
  monto: Dinero;
  /** D-196: el resto en efectivo; solo en `MIXTO`. */
  montoEfectivo?: Dinero | null;
  /** Total del pedido al registrar (D-123). */
  totalPedido: Dinero;
  /** `AAAA-MM-DD`. */
  fecha: string;
  /** D-193: `null` si el Cliente no la escribió, o en efectivo. */
  referencia: string | null;
  /** `null` solo en efectivo (D-191). */
  comprobante: Comprobante | null;
  motivoRechazo: string | null;
  creadoEn: Date;
  revisadoPor: string | null;
  revisadoEn: Date | null;
  /** D-189: `null` o ausente mientras el pedido no se cancele con este pago. */
  devolucion?: Devolucion | null;
  devolucionPor?: string | null;
  devolucionEn?: Date | null;
  /** D-191: cuándo recibió el Vendedor el efectivo; `null` mientras esté por cobrar. */
  cobradoPor?: string | null;
  cobradoEn?: Date | null;
}

export class Pago {
  private constructor(private readonly datos: DatosPago) {}

  static reconstituir(datos: DatosPago): Pago {
    return new Pago({ ...datos, comprobante: datos.comprobante === null ? null : { ...datos.comprobante } });
  }

  /** RF-PAG-03 / RF-PAG-04: el pago nace en revisión, nunca confirmado (RN-01). */
  static registrar(
    datos: Omit<DatosPago, 'estado' | 'motivoRechazo' | 'revisadoPor' | 'revisadoEn'>,
  ): Pago {
    return Pago.reconstituir({ ...datos, estado: 'EN_REVISION', motivoRechazo: null, revisadoPor: null, revisadoEn: null });
  }

  get id(): string {
    return this.datos.id;
  }
  get idPedido(): string {
    return this.datos.idPedido;
  }
  get idCliente(): string {
    return this.datos.idCliente;
  }
  get idVendedor(): string {
    return this.datos.idVendedor;
  }
  get idCambio(): string {
    return this.datos.idCambio;
  }
  get metodo(): MetodoPago {
    return this.datos.metodo;
  }
  get estado(): EstadoPago {
    return this.datos.estado;
  }
  get monto(): Dinero {
    return this.datos.monto;
  }
  get totalPedido(): Dinero {
    return this.datos.totalPedido;
  }
  /** D-196: el resto en efectivo de un pago mixto; `null` en los demás. */
  get montoEfectivo(): Dinero | null {
    return this.datos.montoEfectivo ?? null;
  }
  /** Lo que el Vendedor recibe en efectivo al entregar (0 si todo es transferencia). */
  get efectivo(): Dinero {
    return this.datos.metodo === 'EFECTIVO' ? this.datos.monto : (this.montoEfectivo ?? Dinero.CERO);
  }
  /** D-189 / D-196: lo que se devuelve si se cancela: el efectivo solo cuenta si ya se recibió. */
  get montoRecibido(): Dinero {
    return this.montoEfectivo !== null && this.cobradoEn !== null
      ? this.datos.monto.sumar(this.montoEfectivo)
      : this.datos.monto;
  }
  /** D-123: si no coincide, el panel lo avisa y decide el Vendedor. */
  get montoCoincide(): boolean {
    return this.datos.monto.sumar(this.montoEfectivo ?? Dinero.CERO).esIgualA(this.datos.totalPedido);
  }
  get fecha(): string {
    return this.datos.fecha;
  }
  get referencia(): string | null {
    return this.datos.referencia;
  }
  get comprobante(): Comprobante | null {
    return this.datos.comprobante;
  }
  get motivoRechazo(): string | null {
    return this.datos.motivoRechazo;
  }
  get creadoEn(): Date {
    return this.datos.creadoEn;
  }
  get revisadoPor(): string | null {
    return this.datos.revisadoPor;
  }
  get revisadoEn(): Date | null {
    return this.datos.revisadoEn;
  }

  get devolucion(): Devolucion | null {
    return this.datos.devolucion ?? null;
  }
  get devolucionPor(): string | null {
    return this.datos.devolucionPor ?? null;
  }
  get devolucionEn(): Date | null {
    return this.datos.devolucionEn ?? null;
  }

  get cobradoPor(): string | null {
    return this.datos.cobradoPor ?? null;
  }
  get cobradoEn(): Date | null {
    return this.datos.cobradoEn ?? null;
  }
  /** D-191 / D-196: el Vendedor aceptó el efectivo y todavía no lo recibe. */
  get porCobrar(): boolean {
    return (
      this.datos.metodo !== 'TRANSFERENCIA' &&
      this.datos.estado === 'CONFIRMADO' &&
      this.cobradoEn === null &&
      this.devolucion === null
    );
  }

  /** Lo ven el Cliente dueño y el Vendedor (RNF-04). */
  puedeVerlo(idUsuario: string): boolean {
    return this.datos.idCliente === idUsuario || this.datos.idVendedor === idUsuario;
  }

  /** RN-02 / CA-26: el Vendedor verificó los fondos en su cuenta. En mixto (D-196) acepta además cobrar el resto. */
  confirmar(idVendedor: string, ahora: Date): Pago {
    this.exigirMetodo('TRANSFERENCIA', 'MIXTO');
    this.exigirEnRevision();
    return Pago.reconstituir({ ...this.datos, estado: 'CONFIRMADO', revisadoPor: idVendedor, revisadoEn: ahora });
  }

  /** D-191: el Vendedor acepta cobrar en efectivo al entregar. El dinero sigue por cobrar. */
  aceptarEfectivo(idVendedor: string, ahora: Date): Pago {
    this.exigirMetodo('EFECTIVO');
    this.exigirEnRevision();
    return Pago.reconstituir({ ...this.datos, estado: 'CONFIRMADO', revisadoPor: idVendedor, revisadoEn: ahora });
  }

  /** D-191: el Vendedor recibió el efectivo. Repetirlo no cambia nada. */
  cobrarEfectivo(idVendedor: string, ahora: Date): Pago {
    this.exigirMetodo('EFECTIVO', 'MIXTO');
    if (this.datos.estado !== 'CONFIRMADO' || (this.cobradoEn === null && !this.porCobrar)) {
      throw new EfectivoNoCobrableError();
    }
    return this.cobradoEn === null
      ? Pago.reconstituir({ ...this.datos, cobradoPor: idVendedor, cobradoEn: ahora })
      : this;
  }

  /** CA-26: no hay evidencia del pago o hay una inconsistencia. En efectivo (D-191): el Vendedor pide transferencia. */
  rechazar(idVendedor: string, motivo: string, ahora: Date): Pago {
    this.exigirEnRevision();
    return Pago.reconstituir({
      ...this.datos,
      estado: 'RECHAZADO',
      motivoRechazo: motivo,
      revisadoPor: idVendedor,
      revisadoEn: ahora,
    });
  }

  /**
   * D-189: el pedido se canceló. Un pago rechazado no debe nada, ni el efectivo que no se cobró (D-191);
   * los demás esperan al Vendedor.
   */
  alCancelarPedido(): Pago {
    return this.datos.estado === 'RECHAZADO' || (this.datos.metodo === 'EFECTIVO' && this.cobradoEn === null)
      ? this
      : Pago.reconstituir({ ...this.datos, devolucion: 'PENDIENTE', devolucionPor: null, devolucionEn: null });
  }

  /**
   * D-189: el Vendedor cierra la devolución. Si el pago seguía en revisión también queda revisado:
   * confirmado si el dinero llegó (y ya lo devolvió), rechazado si no llegó.
   */
  resolverDevolucion(resultado: ResultadoDevolucion, idVendedor: string, ahora: Date): Pago {
    if (this.devolucion !== 'PENDIENTE') {
      throw new DevolucionNoPendienteError();
    }
    const cierre = { devolucion: resultado, devolucionPor: idVendedor, devolucionEn: ahora };
    if (this.datos.estado !== 'EN_REVISION') {
      if (resultado === 'SIN_DINERO') {
        throw errorDeCampo('resultado', MENSAJE_DINERO_CONFIRMADO);
      }
      return Pago.reconstituir({ ...this.datos, ...cierre });
    }
    const revisado =
      resultado === 'DEVUELTO' ? this.confirmar(idVendedor, ahora) : this.rechazar(idVendedor, MOTIVO_SIN_DINERO, ahora);
    return Pago.reconstituir({ ...revisado.datos, ...cierre });
  }

  private exigirMetodo(...metodos: MetodoPago[]): void {
    if (!metodos.includes(this.datos.metodo)) {
      throw new MetodoDelPagoError(this.datos.metodo);
    }
  }

  private exigirEnRevision(): void {
    if (this.datos.estado !== 'EN_REVISION') {
      throw new PagoYaRevisadoError();
    }
  }
}
