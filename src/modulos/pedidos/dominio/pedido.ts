import { Dinero } from '../../../compartido/dominio/dinero.js';
import { errorDeCampo } from '../../../compartido/dominio/error-campo.js';
import type { Entrega } from './entrega.js';
import {
  ESTADOS_MODIFICABLES,
  exigirTransicion,
  type EstadoPedido,
  type ResponsableTransicion,
} from './estado-pedido.js';
import {
  LineaConPrecioError,
  LineaNoEncontradaError,
  LineaSinPrecioError,
  PedidoEnRevisionError,
  PedidoNoModificableError,
  PedidoSinRevisionError,
  SinEncomiendaError,
  TransicionNoPermitidaError,
  UnicaLineaError,
} from './errores-pedidos.js';

/**
 * Pedido del Cliente (F6; contrato pedidos.md). Dominio puro: sin NestJS ni TypeORM.
 * Cada línea guarda el nombre y el precio **del servidor** al recibir (PA-07, RN-07).
 */

export type TipoLinea = 'INMEDIATA' | 'ENCARGO';
/** D-113 / D-114: por qué una línea necesita la revisión del Vendedor. */
export type SenalLinea = 'SIN_STOCK' | 'CODIGO_NO_VIGENTE';
export type CanceladoPor = 'CLIENTE' | 'VENDEDOR';

export const LINEAS_MAXIMAS = 50;
export const CANTIDAD_MINIMA = 1;
export const CANTIDAD_MAXIMA = 99;
export const NOTA_MAXIMA = 300;
export const NOTA_REVISION_MINIMA = 3;

const FORMATO_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const FORMATO_CODIGO = /^[A-Z0-9]{1,20}$/;

export const MENSAJE_ID_CAMBIO = 'Envía el identificador del cambio (UUID) generado en el celular.';
export const MENSAJE_FECHA_DISPOSITIVO = 'Envía la fecha de creación en el celular (ISO 8601).';
export const MENSAJE_NOTA = `La nota puede tener hasta ${NOTA_MAXIMA} caracteres.`;
export const MENSAJE_NOTA_REVISION = `Escribe la alternativa o la fecha propuesta (de ${NOTA_REVISION_MINIMA} a ${NOTA_MAXIMA} caracteres).`;
export const MENSAJE_LINEAS = `El pedido debe tener de 1 a ${LINEAS_MAXIMAS} productos.`;
export const MENSAJE_LINEA = 'Cada producto necesita su tipo, su identificador o códigos, la cantidad (1 a 99) y el precio que viste.';
export const MENSAJE_CODIGOS = 'Escribe un código del catálogo, o los dos de un SET o de una oferta 2x1.';
export const MENSAJE_REPETIDA = 'Hay un producto repetido en el pedido.';
export const MENSAJE_CAMBIOS = 'Envía las líneas a cambiar con su cantidad (0 a 99); el pedido debe quedar con al menos un producto.';

/** Una línea tal como la envía el celular, ya validada. */
export type LineaEntrada =
  | {
      readonly tipo: 'INMEDIATA';
      readonly productoId: string;
      readonly cantidad: number;
      readonly precioVisto: Dinero;
    }
  | {
      readonly tipo: 'ENCARGO';
      readonly catalogoId: string;
      /** Uno, o dos en un SET de combinación (D-111). */
      readonly codigos: readonly string[];
      readonly cantidad: number;
      readonly precioVisto: Dinero;
    };

export function validarIdCambio(entrada: unknown, campo = 'idCambio'): string {
  if (typeof entrada !== 'string' || !FORMATO_UUID.test(entrada)) {
    throw errorDeCampo(campo, MENSAJE_ID_CAMBIO);
  }
  return entrada.toLowerCase();
}

/** Fecha del celular; si viene del futuro (reloj adelantado) se usa la del servidor. */
export function validarFechaDispositivo(entrada: unknown, ahora: Date): Date {
  if (typeof entrada !== 'string' || !/^\d{4}-\d{2}-\d{2}T/.test(entrada)) {
    throw errorDeCampo('creadoEnDispositivo', MENSAJE_FECHA_DISPOSITIVO);
  }
  const fecha = new Date(entrada);
  if (Number.isNaN(fecha.getTime())) {
    throw errorDeCampo('creadoEnDispositivo', MENSAJE_FECHA_DISPOSITIVO);
  }
  return fecha.getTime() > ahora.getTime() ? ahora : fecha;
}

/** Nota opcional (D-117): vacía → `null`; hasta 300 caracteres. */
export function validarNota(entrada: unknown, campo = 'nota'): string | null {
  if (entrada === undefined || entrada === null) {
    return null;
  }
  if (typeof entrada !== 'string') {
    throw errorDeCampo(campo, MENSAJE_NOTA);
  }
  const recortada = entrada.trim().replace(/\s+/g, ' ');
  if ([...recortada].length > NOTA_MAXIMA) {
    throw errorDeCampo(campo, MENSAJE_NOTA);
  }
  return recortada === '' ? null : recortada;
}

/** D-184: quién recibe el pedido en Ecuador cuando es para otra persona. */
export interface Destinatario {
  readonly nombre: string;
  /** Celular de Ecuador en E.164. */
  readonly telefono: string;
  readonly ciudad: string;
}

export const MENSAJE_DESTINATARIO_NOMBRE = 'Escribe el nombre de quien recibe (de 2 a 100 caracteres).';
export const MENSAJE_DESTINATARIO_TELEFONO =
  'Escribe el celular de Ecuador de quien recibe, por ejemplo 0991234567.';
export const MENSAJE_DESTINATARIO_CIUDAD = 'Escribe la ciudad de Ecuador donde se entrega (de 2 a 80 caracteres).';

/** Sin datos → `null` (el pedido es para quien lo hace). Con datos, los tres son obligatorios. */
export function validarDestinatario(entrada: unknown): Destinatario | null {
  if (entrada === undefined || entrada === null) return null;
  const datos = (typeof entrada === 'object' ? entrada : {}) as Record<string, unknown>;
  const texto = (campo: string, maximo: number, mensaje: string): string => {
    const valor = datos[campo];
    const limpio = typeof valor === 'string' ? valor.trim().replace(/\s+/g, ' ') : '';
    if ([...limpio].length < 2 || [...limpio].length > maximo) throw errorDeCampo(`destinatario.${campo}`, mensaje);
    return limpio;
  };
  const nombre = texto('nombre', 100, MENSAJE_DESTINATARIO_NOMBRE);
  const numero = String(typeof datos['telefono'] === 'string' ? datos['telefono'] : '').replace(/[\s-]/g, '');
  const celular = /^(?:0|\+593)(9\d{8})$/.exec(numero)?.[1];
  if (celular === undefined) throw errorDeCampo('destinatario.telefono', MENSAJE_DESTINATARIO_TELEFONO);
  return { nombre, telefono: `+593${celular}`, ciudad: texto('ciudad', 80, MENSAJE_DESTINATARIO_CIUDAD) };
}

export function validarNotaRevision(entrada: unknown): string {
  const nota = typeof entrada === 'string' ? validarNota(entrada) : null;
  if (nota === null || [...nota].length < NOTA_REVISION_MINIMA) {
    throw errorDeCampo('nota', MENSAJE_NOTA_REVISION);
  }
  return nota;
}

function esCantidad(valor: unknown): valor is number {
  return Number.isInteger(valor) && (valor as number) >= CANTIDAD_MINIMA && (valor as number) <= CANTIDAD_MAXIMA;
}

function precioDe(valor: unknown): Dinero | null {
  if (typeof valor !== 'string') {
    return null;
  }
  try {
    const dinero = Dinero.desdeTexto(valor);
    return dinero.esMayorQue(Dinero.CERO) ? dinero : null;
  } catch {
    return null;
  }
}

/**
 * Uno o dos códigos, sin espacios y en mayúsculas; `null` si no son válidos. D-171: en una oferta 2x1 el
 * segundo puede ser el mismo producto (el catálogo decide si vale).
 */
function codigosDe(entrada: unknown): string[] | null {
  if (!Array.isArray(entrada) || entrada.length < 1 || entrada.length > 2) {
    return null;
  }
  const codigos = entrada.map((c) => (typeof c === 'string' ? c.replace(/\s+/g, '').toUpperCase() : ''));
  return codigos.every((c) => FORMATO_CODIGO.test(c)) ? codigos : null;
}

/** BE-01: los códigos nuevos de una línea sin precio. */
export function validarCodigos(entrada: unknown): string[] {
  const codigos = codigosDe(entrada);
  if (codigos === null) {
    throw errorDeCampo('codigos', MENSAJE_CODIGOS);
  }
  return codigos;
}

function lineaDe(entrada: unknown): LineaEntrada {
  if (typeof entrada !== 'object' || entrada === null) {
    throw errorDeCampo('lineas', MENSAJE_LINEA);
  }
  const l = entrada as Record<string, unknown>;
  const precioVisto = precioDe(l['precioVisto']);
  if (!esCantidad(l['cantidad']) || precioVisto === null) {
    throw errorDeCampo('lineas', MENSAJE_LINEA);
  }
  const cantidad = l['cantidad'];
  if (l['tipo'] === 'INMEDIATA' && typeof l['productoId'] === 'string' && FORMATO_UUID.test(l['productoId'])) {
    return { tipo: 'INMEDIATA', productoId: l['productoId'].toLowerCase(), cantidad, precioVisto };
  }
  const codigos = codigosDe(l['codigos']);
  if (
    l['tipo'] === 'ENCARGO' &&
    typeof l['catalogoId'] === 'string' &&
    FORMATO_UUID.test(l['catalogoId']) &&
    codigos !== null
  ) {
    return { tipo: 'ENCARGO', catalogoId: l['catalogoId'].toLowerCase(), codigos, cantidad, precioVisto };
  }
  throw errorDeCampo('lineas', MENSAJE_LINEA);
}

/** Clave para detectar líneas repetidas (el mismo producto o los mismos códigos). */
export function claveLinea(linea: LineaEntrada): string {
  return linea.tipo === 'INMEDIATA'
    ? `P:${linea.productoId}`
    : `E:${linea.catalogoId}:${[...linea.codigos].toSorted().join('+')}`;
}

export function validarLineas(entrada: unknown): LineaEntrada[] {
  if (!Array.isArray(entrada) || entrada.length === 0 || entrada.length > LINEAS_MAXIMAS) {
    throw errorDeCampo('lineas', MENSAJE_LINEAS);
  }
  const lineas = entrada.map(lineaDe);
  if (new Set(lineas.map(claveLinea)).size !== lineas.length) {
    throw errorDeCampo('lineas', MENSAJE_REPETIDA);
  }
  return lineas;
}

/** Cambios de cantidad de un pedido (D-116): `[{ id, cantidad 0..99 }]`, sin repetir líneas. */
export function validarCambiosLineas(entrada: unknown): { id: string; cantidad: number }[] {
  if (!Array.isArray(entrada) || entrada.length === 0 || entrada.length > LINEAS_MAXIMAS) {
    throw errorDeCampo('lineas', MENSAJE_CAMBIOS);
  }
  const cambios = entrada.map((c: unknown) => {
    const cambio = (typeof c === 'object' && c !== null ? c : {}) as Record<string, unknown>;
    const cantidad = cambio['cantidad'];
    if (
      typeof cambio['id'] !== 'string' ||
      !FORMATO_UUID.test(cambio['id']) ||
      !Number.isInteger(cantidad) ||
      (cantidad as number) < 0 ||
      (cantidad as number) > CANTIDAD_MAXIMA
    ) {
      throw errorDeCampo('lineas', MENSAJE_CAMBIOS);
    }
    return { id: cambio['id'].toLowerCase(), cantidad: cantidad as number };
  });
  if (new Set(cambios.map((c) => c.id)).size !== cambios.length) {
    throw errorDeCampo('lineas', MENSAJE_CAMBIOS);
  }
  return cambios;
}

export interface LineaPedido {
  readonly id: string;
  readonly posicion: number;
  readonly tipo: TipoLinea;
  readonly productoId: string | null;
  readonly catalogoId: string | null;
  readonly codigos: readonly string[];
  /** Copia del servidor al recibir (PA-07). */
  readonly nombre: string;
  /** D-182: lo que el producto trae gratis según la revista («Loción Perfumada, 200 ml»); uno por unidad. */
  readonly regalo?: string | null;
  /** Precio del servidor; `null` en una línea `CODIGO_NO_VIGENTE` (no suma al total). */
  readonly precioUnitario: Dinero | null;
  readonly cantidad: number;
  /** Unidades reservadas del stock (solo entrega inmediata; 0 en encargo). */
  readonly cantidadReservada: number;
  readonly senal: SenalLinea | null;
  /** PA-08: el precio que vio el Cliente si el del servidor es otro. */
  readonly precioAnterior: Dinero | null;
  /**
   * D-137: porcentaje de la promoción por productos iguales, fijado al recibir el pedido (D-173: 10 stock,
   * 5 revista, 2 revista 2x1 o SET; 0 sin precio o en pedidos anteriores a la promoción).
   */
  readonly porcentajePromocion: number;
  /** D-173: `true` en pedidos anteriores al 21-12-2026: descuentan una de cada par y no solo la 2.ª unidad. */
  readonly promocionPorPares?: boolean;
  /** D-200: marca del producto al recibir el pedido; ausente o `null` si no se conoce. */
  readonly marcaId?: string | null;
}

/** BE-05: la línea quedó señalada por algo que antes no tenía, o le faltan más unidades que antes. */
export function esProblemaNuevo(antes: LineaPedido | undefined, despues: LineaPedido): boolean {
  if (despues.senal === null) {
    return false;
  }
  if (antes === undefined || antes.senal !== despues.senal) {
    return true;
  }
  const faltan = (l: LineaPedido): number => l.cantidad - l.cantidadReservada;
  return despues.senal === 'SIN_STOCK' && faltan(despues) > faltan(antes);
}

function totalDe(montos: readonly Dinero[]): Dinero {
  return montos.reduce((suma, monto) => suma.sumar(monto), Dinero.CERO);
}

export function totalDeLinea(linea: LineaPedido): Dinero {
  return linea.precioUnitario === null ? Dinero.CERO : linea.precioUnitario.multiplicar(linea.cantidad);
}

/** D-173: porcentajes de la promoción por productos iguales (solo en la 2.ª unidad). */
export const PROMOCION_STOCK = 10;
export const PROMOCION_REVISTA = 5;
export const PROMOCION_REVISTA_OFERTA = 2;

/**
 * D-173: el porcentaje de una línea al recibirla. Stock (entrega inmediata) 10 %; revista 5 %;
 * revista que ya es oferta 2x1 o SET de combinación 2 %; una línea sin precio no tiene promoción.
 */
export function porcentajePromocionDe(tipo: TipoLinea, conPrecio: boolean, esOfertaRevista: boolean): number {
  if (!conPrecio) {
    return 0;
  }
  if (tipo === 'INMEDIATA') {
    return PROMOCION_STOCK;
  }
  return esOfertaRevista ? PROMOCION_REVISTA_OFERTA : PROMOCION_REVISTA;
}

/**
 * D-173: descuento por promoción de una línea. Solo entre unidades del mismo producto (la misma
 * línea) y solo en la 2.ª unidad, aunque lleve más. Los pedidos anteriores conservan la regla de D-137
 * (una de cada par: 2.ª, 4.ª, 6.ª…) para que su total no cambie. Redondeo al centavo.
 */
export function descuentoPromocionDe(linea: LineaPedido): Dinero {
  const pares = Math.floor(linea.cantidad / 2);
  const conDescuento = linea.promocionPorPares === true ? pares : Math.min(pares, 1);
  if (linea.precioUnitario === null || conDescuento === 0 || linea.porcentajePromocion <= 0) {
    return Dinero.CERO;
  }
  return linea.precioUnitario.multiplicar(conDescuento).porcentaje(linea.porcentajePromocion);
}

/** D-100: porcentajes fijos del premio de fidelidad (D-102). */
export const PORCENTAJE_UNA_UNIDAD = 35;
export const PORCENTAJE_VARIAS_UNIDADES = 50;

/**
 * D-100: descuento del premio de fidelidad. Se cuentan las unidades de las líneas con precio (una
 * línea `CODIGO_NO_VIGENTE` no tiene precio y no cuenta): con 1 unidad, 35 % de esa unidad; con 2 o
 * más, 50 % de una unidad del producto de menor precio unitario. Redondeo al centavo.
 */
export function descuentoFidelidad(lineas: readonly LineaPedido[]): Dinero {
  const conPrecio = lineas.filter(
    (l): l is LineaPedido & { precioUnitario: Dinero } => l.precioUnitario !== null && l.cantidad > 0,
  );
  const unidades = conPrecio.reduce((suma, l) => suma + l.cantidad, 0);
  if (unidades === 0) {
    return Dinero.CERO;
  }
  const masBarato = conPrecio
    .map((l) => l.precioUnitario)
    .reduce((menor, precio) => (precio.esMenorQue(menor) ? precio : menor));
  return masBarato.porcentaje(unidades === 1 ? PORCENTAJE_UNA_UNIDAD : PORCENTAJE_VARIAS_UNIDADES);
}

export interface Cancelacion {
  readonly por: CanceladoPor;
  readonly motivo: string | null;
  readonly en: Date;
}

export interface DatosPedido {
  id: string;
  numero: number;
  idCliente: string;
  idVendedor: string;
  estado: EstadoPedido;
  enRevision: boolean;
  nota: string | null;
  /** D-184: `null` o ausente si el pedido es para quien lo hace. */
  destinatario?: Destinatario | null;
  /** D-195: `null` o ausente en los pedidos anteriores. */
  entrega?: Entrega | null;
  notaRevision: string | null;
  creadoEnDispositivo: Date;
  creadoEn: Date;
  actualizadoEn: Date;
  cancelacion: Cancelacion | null;
  /** D-200: cuándo pasó a Entregado; `null` o ausente si todavía no. */
  entregadoEn?: Date | null;
  lineas: LineaPedido[];
  /** FID (D-99): premio de fidelidad que usa este pedido; `null` si no usa ninguno. */
  idPremioFidelidad: string | null;
}

/** «P-000123». */
export function numeroLegible(numero: number): string {
  return `P-${String(numero).padStart(6, '0')}`;
}

export class Pedido {
  private constructor(private readonly datos: DatosPedido) {}

  static reconstituir(datos: DatosPedido): Pedido {
    return new Pedido({ ...datos, lineas: datos.lineas.map((l) => ({ ...l, codigos: [...l.codigos] })) });
  }

  /**
   * El servidor recibe un pedido nuevo (DERCA: «nuevo, con conexión» o «Pendiente de
   * sincronización» → Recibido). Queda en revisión si alguna línea tiene señal (PA-03).
   */
  static recibir(
    datos: Omit<DatosPedido, 'estado' | 'enRevision' | 'cancelacion' | 'notaRevision' | 'actualizadoEn' | 'idPremioFidelidad'> & {
      idPremioFidelidad?: string | null;
    },
  ): Pedido {
    exigirTransicion(null, 'RECIBIDO', 'SISTEMA');
    return Pedido.reconstituir({
      ...datos,
      estado: 'RECIBIDO',
      enRevision: datos.lineas.some((l) => l.senal !== null),
      cancelacion: null,
      notaRevision: null,
      actualizadoEn: datos.creadoEn,
      idPremioFidelidad: datos.idPremioFidelidad ?? null,
    });
  }

  get id(): string {
    return this.datos.id;
  }
  get numero(): number {
    return this.datos.numero;
  }
  get idCliente(): string {
    return this.datos.idCliente;
  }
  get idVendedor(): string {
    return this.datos.idVendedor;
  }
  get estado(): EstadoPedido {
    return this.datos.estado;
  }
  get enRevision(): boolean {
    return this.datos.enRevision;
  }
  get nota(): string | null {
    return this.datos.nota;
  }
  get destinatario(): Destinatario | null {
    return this.datos.destinatario ?? null;
  }
  get entrega(): Entrega | null {
    return this.datos.entrega ?? null;
  }
  /** D-195: solo el delivery suma al total; la encomienda se paga aparte (D-197). */
  get costoEnvio(): Dinero {
    return this.entrega?.costo ?? Dinero.CERO;
  }
  get notaRevision(): string | null {
    return this.datos.notaRevision;
  }
  get creadoEnDispositivo(): Date {
    return this.datos.creadoEnDispositivo;
  }
  get creadoEn(): Date {
    return this.datos.creadoEn;
  }
  get actualizadoEn(): Date {
    return this.datos.actualizadoEn;
  }
  get cancelacion(): Cancelacion | null {
    return this.datos.cancelacion;
  }
  get entregadoEn(): Date | null {
    return this.datos.entregadoEn ?? null;
  }
  get lineas(): readonly LineaPedido[] {
    return this.datos.lineas;
  }
  /** D-95: subtotal de la sección «Entrega inmediata». */
  get subtotalInmediata(): Dinero {
    return totalDe(this.datos.lineas.filter((l) => l.tipo === 'INMEDIATA').map(totalDeLinea));
  }
  /** D-95: subtotal de la sección «Por encargo». */
  get subtotalEncargo(): Dinero {
    return totalDe(this.datos.lineas.filter((l) => l.tipo === 'ENCARGO').map(totalDeLinea));
  }
  /** Suma de las líneas, antes de la promoción y del descuento de fidelidad. */
  get subtotal(): Dinero {
    return this.subtotalInmediata.sumar(this.subtotalEncargo);
  }
  get idPremioFidelidad(): string | null {
    return this.datos.idPremioFidelidad;
  }
  /** D-137: suma de las promociones por productos iguales (se recalcula si cambia una cantidad). */
  get descuentoPromociones(): Dinero {
    return totalDe(this.datos.lineas.map(descuentoPromocionDe));
  }
  /** FID (D-100): se recalcula con las líneas actuales; 0 si el pedido no usa un premio. */
  get descuentoFidelidad(): Dinero {
    return this.datos.idPremioFidelidad === null ? Dinero.CERO : descuentoFidelidad(this.datos.lineas);
  }
  /**
   * Lo que paga el Cliente (F7 cobra este total): subtotal, menos la promoción (D-137) y luego el
   * premio de fidelidad (calculado sobre el precio completo, D-100; D-137). El delivery se suma al final: no
   * recibe descuentos (D-195).
   */
  get total(): Dinero {
    return this.subtotal
      .restarHastaCero(this.descuentoPromociones)
      .restarHastaCero(this.descuentoFidelidad)
      .sumar(this.costoEnvio);
  }

  /** FID (D-100): al cancelarse, el premio vuelve al Cliente y el pedido queda sin descuento. */
  sinPremio(ahora: Date): Pedido {
    return Pedido.reconstituir({ ...this.datos, idPremioFidelidad: null, actualizadoEn: ahora });
  }

  esDe(idUsuario: string): boolean {
    return this.datos.idCliente === idUsuario;
  }

  /**
   * RF-PED-07 / PA-04 / D-115: pasa a Cancelado (desde cualquier estado menos Entregado y
   * Cancelado). Las reservas las devuelve la aplicación con el inventario (CA-22).
   */
  cancelar(por: CanceladoPor, motivo: string | null, ahora: Date): Pedido {
    exigirTransicion(this.datos.estado, 'CANCELADO', por as ResponsableTransicion);
    return Pedido.reconstituir({
      ...this.datos,
      estado: 'CANCELADO',
      // BE-07: un pedido cancelado ya no tiene nada que revisar.
      enRevision: false,
      cancelacion: { por, motivo, en: ahora },
      actualizadoEn: ahora,
    });
  }

  /** D-116 / PA-06: el Cliente modifica solo en Recibido o Pendiente de pago (en el servidor). */
  exigirModificable(): void {
    if (this.datos.estado === 'PENDIENTE_SINCRONIZACION' || !ESTADOS_MODIFICABLES.includes(this.datos.estado)) {
      throw new PedidoNoModificableError();
    }
  }

  /**
   * Reemplaza las líneas tras una modificación (la aplicación ya ajustó las reservas). BE-05: entra en
   * revisión solo si el cambio trae un problema nuevo; el que el Vendedor ya respondió no la reabre.
   */
  conLineas(lineas: LineaPedido[], ahora: Date): Pedido {
    const anteriores = new Map(this.datos.lineas.map((l) => [l.id, l]));
    return Pedido.reconstituir({
      ...this.datos,
      lineas,
      enRevision: this.datos.enRevision || lineas.some((l) => esProblemaNuevo(anteriores.get(l.id), l)),
      actualizadoEn: ahora,
    });
  }

  /**
   * D-147: actualiza lo apartado de cada línea (la aplicación ya reservó con el inventario) sin
   * tocar la marca de revisión: una línea completa ya no lleva `SIN_STOCK`.
   */
  conReservas(lineas: LineaPedido[], ahora: Date): Pedido {
    return Pedido.reconstituir({ ...this.datos, lineas, actualizadoEn: ahora });
  }

  /**
   * F7: cambia de estado según la tabla única del DERCA (pagos y cierre del ciclo). Cualquier
   * transición que no esté en la tabla falla con 409 `TRANSICION_NO_PERMITIDA` (RNF-15).
   * D-185: con un producto sin precio no se paga ni se avanza. El Vendedor sí puede confirmar o rechazar
   * un pago ya enviado, para no dejar ese dinero sin respuesta.
   */
  transicionar(hacia: EstadoPedido, responsable: ResponsableTransicion, ahora: Date, efectivo = false): Pedido {
    exigirTransicion(this.datos.estado, hacia, responsable, efectivo);
    if (hacia !== 'PAGO_CONFIRMADO' && hacia !== 'PAGO_RECHAZADO') {
      this.exigirConPrecio(responsable === 'CLIENTE');
    }
    return Pedido.reconstituir({
      ...this.datos,
      estado: hacia,
      entregadoEn: hacia === 'ENTREGADO' ? ahora : null,
      actualizadoEn: ahora,
    });
  }

  /** D-185: el Cliente ve que su Vendedor lo revisa; el Vendedor, qué producto debe quitar o cambiar. */
  exigirConPrecio(paraCliente: boolean): void {
    const sinPrecio = this.datos.lineas.filter((l) => l.precioUnitario === null);
    if (sinPrecio.length > 0) {
      throw paraCliente ? new PedidoEnRevisionError() : new LineaSinPrecioError(sinPrecio.map((l) => l.nombre));
    }
  }

  /** D-185: la línea sin precio que el Vendedor quiere quitar o cambiar. */
  lineaSinPrecio(idLinea: string): LineaPedido {
    const linea = this.datos.lineas.find((l) => l.id === idLinea);
    if (linea === undefined) {
      throw new LineaNoEncontradaError();
    }
    if (linea.precioUnitario !== null) {
      throw new LineaConPrecioError();
    }
    return linea;
  }

  /**
   * D-185: el Vendedor quita un producto sin precio, en cualquier estado menos Entregado y Cancelado: como
   * no sumaba, el total no cambia. No toca la marca de revisión.
   */
  quitarLineaSinPrecio(idLinea: string, ahora: Date): Pedido {
    if (this.datos.estado === 'ENTREGADO' || this.datos.estado === 'CANCELADO') {
      throw new TransicionNoPermitidaError(this.datos.estado, this.datos.estado);
    }
    this.lineaSinPrecio(idLinea);
    if (this.datos.lineas.length === 1) {
      throw new UnicaLineaError();
    }
    const lineas = this.datos.lineas.filter((l) => l.id !== idLinea).map((l, posicion) => ({ ...l, posicion }));
    return Pedido.reconstituir({ ...this.datos, lineas, actualizadoEn: ahora });
  }

  /**
   * D-185: el Vendedor cambia un producto sin precio por otro del catálogo vigente. Sube el total, así que
   * solo antes de pagar, y el pedido queda en revisión para que el Vendedor se lo explique al Cliente.
   */
  cambiarLineaSinPrecio(nueva: LineaPedido, ahora: Date): Pedido {
    this.exigirModificable();
    this.lineaSinPrecio(nueva.id);
    return Pedido.reconstituir({
      ...this.datos,
      lineas: this.datos.lineas.map((l) => (l.id === nueva.id ? nueva : l)),
      enRevision: true,
      actualizadoEn: ahora,
    });
  }

  /**
   * D-197: el Vendedor anota cuánto cuesta la encomienda (`null` lo borra). El Cliente lo ve «aparte»: no
   * cambia el total ni detiene el pago.
   */
  conCostoEncomienda(costo: Dinero | null, ahora: Date): Pedido {
    if (this.entrega?.tipo !== 'ENCOMIENDA') {
      throw new SinEncomiendaError();
    }
    if (this.datos.estado === 'ENTREGADO' || this.datos.estado === 'CANCELADO') {
      throw new TransicionNoPermitidaError(this.datos.estado, this.datos.estado);
    }
    return Pedido.reconstituir({
      ...this.datos,
      entrega: { ...this.entrega, costoEncomienda: costo },
      actualizadoEn: ahora,
    });
  }

  /** D-124: con el pedido en revisión no se elige método de pago. */
  exigirSinRevision(): void {
    if (this.datos.enRevision) {
      throw new PedidoEnRevisionError();
    }
  }

  /** RF-PED-08: el Vendedor propone una alternativa o una fecha y quita la marca. */
  resolverRevision(nota: string, ahora: Date): Pedido {
    if (!this.datos.enRevision) {
      throw new PedidoSinRevisionError();
    }
    this.exigirConPrecio(false);
    return Pedido.reconstituir({ ...this.datos, enRevision: false, notaRevision: nota, actualizadoEn: ahora });
  }
}
