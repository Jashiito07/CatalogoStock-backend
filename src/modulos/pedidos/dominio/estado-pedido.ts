import { TransicionNoPermitidaError } from './errores-pedidos.js';

/**
 * Estados del pedido (AGENTS.md y DERCA, sección 6). Ni uno más: no se agregan estados.
 * `PENDIENTE_SINCRONIZACION` solo existe en el celular (RN-06); el servidor recibe en `RECIBIDO`.
 */
export const ESTADOS_PEDIDO = [
  'PENDIENTE_SINCRONIZACION',
  'RECIBIDO',
  'PENDIENTE_PAGO',
  'PAGO_EN_REVISION',
  'PAGO_CONFIRMADO',
  'PAGO_RECHAZADO',
  'CONFIRMADO',
  'PREPARADO',
  'ENTREGADO',
  'CANCELADO',
] as const;

export type EstadoPedido = (typeof ESTADOS_PEDIDO)[number];

/** Quién provoca una transición (columna «Responsable» del DERCA). */
export type ResponsableTransicion = 'SISTEMA' | 'CLIENTE' | 'VENDEDOR';

interface Transicion {
  readonly desde: EstadoPedido | null;
  readonly hacia: EstadoPedido;
  readonly responsables: readonly ResponsableTransicion[];
  /** D-191: solo si el pedido se paga en efectivo al recibirlo. */
  readonly soloEfectivo?: true;
}

/**
 * Tabla única de transiciones (DERCA, sección 6). `desde: null` es un pedido nuevo. Cualquier
 * transición que no esté aquí falla (RNF-15). Cancelar se agrega abajo desde cada estado
 * excepto `ENTREGADO` y `CANCELADO` (PA-04, D-115: Cancelado es final).
 */
const TRANSICIONES_BASE: readonly Transicion[] = [
  { desde: null, hacia: 'PENDIENTE_SINCRONIZACION', responsables: ['SISTEMA'] },
  { desde: null, hacia: 'RECIBIDO', responsables: ['SISTEMA'] },
  { desde: 'PENDIENTE_SINCRONIZACION', hacia: 'RECIBIDO', responsables: ['SISTEMA'] },
  { desde: 'RECIBIDO', hacia: 'PENDIENTE_PAGO', responsables: ['CLIENTE'] },
  { desde: 'PENDIENTE_PAGO', hacia: 'PAGO_EN_REVISION', responsables: ['CLIENTE'] },
  { desde: 'PAGO_EN_REVISION', hacia: 'PAGO_CONFIRMADO', responsables: ['VENDEDOR'] },
  { desde: 'PAGO_EN_REVISION', hacia: 'PAGO_RECHAZADO', responsables: ['VENDEDOR'] },
  { desde: 'PENDIENTE_PAGO', hacia: 'PAGO_CONFIRMADO', responsables: ['SISTEMA'] },
  { desde: 'PENDIENTE_PAGO', hacia: 'PAGO_RECHAZADO', responsables: ['SISTEMA'] },
  { desde: 'PAGO_RECHAZADO', hacia: 'PENDIENTE_PAGO', responsables: ['CLIENTE'] },
  { desde: 'PAGO_CONFIRMADO', hacia: 'CONFIRMADO', responsables: ['VENDEDOR'] },
  // D-191 (cambia RN-17): el Vendedor acepta cobrar en efectivo al entregar; no hay pago previo que confirmar.
  { desde: 'PAGO_EN_REVISION', hacia: 'CONFIRMADO', responsables: ['VENDEDOR'], soloEfectivo: true },
  { desde: 'CONFIRMADO', hacia: 'PREPARADO', responsables: ['VENDEDOR'] },
  { desde: 'PREPARADO', hacia: 'ENTREGADO', responsables: ['VENDEDOR'] },
];

/** Estados desde los que se puede cancelar (todos menos Entregado y el propio Cancelado). */
export const ESTADOS_CANCELABLES: readonly EstadoPedido[] = ESTADOS_PEDIDO.filter(
  (estado) => estado !== 'ENTREGADO' && estado !== 'CANCELADO',
);

const TRANSICIONES: readonly Transicion[] = [
  ...TRANSICIONES_BASE,
  ...ESTADOS_CANCELABLES.map(
    (desde): Transicion => ({ desde, hacia: 'CANCELADO', responsables: ['CLIENTE', 'VENDEDOR'] }),
  ),
];

/** PA-06 / D-116: el Cliente modifica en estos estados (en el servidor, desde Recibido). */
export const ESTADOS_MODIFICABLES: readonly EstadoPedido[] = [
  'PENDIENTE_SINCRONIZACION',
  'RECIBIDO',
  'PENDIENTE_PAGO',
];

export function esEstadoPedido(valor: unknown): valor is EstadoPedido {
  return typeof valor === 'string' && (ESTADOS_PEDIDO as readonly string[]).includes(valor);
}

/** `true` si la transición está en la tabla para ese responsable; las de efectivo (D-191), solo con `efectivo`. */
export function puedeTransicionar(
  desde: EstadoPedido | null,
  hacia: EstadoPedido,
  responsable: ResponsableTransicion,
  efectivo = false,
): boolean {
  return TRANSICIONES.some(
    (t) =>
      t.desde === desde &&
      t.hacia === hacia &&
      t.responsables.includes(responsable) &&
      (t.soloEfectivo !== true || efectivo),
  );
}

/** Falla con 409 `TRANSICION_NO_PERMITIDA` si la transición no está en la tabla. */
export function exigirTransicion(
  desde: EstadoPedido | null,
  hacia: EstadoPedido,
  responsable: ResponsableTransicion,
  efectivo = false,
): void {
  if (!puedeTransicionar(desde, hacia, responsable, efectivo)) {
    throw new TransicionNoPermitidaError(desde, hacia);
  }
}
