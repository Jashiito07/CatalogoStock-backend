import { Allow } from 'class-validator';

/** Los campos los validan el dominio y los casos de uso (mensajes en español con el campo). */
export class GuardarCuentasDto {
  @Allow()
  cuentas: unknown;
}

export class ElegirMetodoDto {
  @Allow()
  idCambio: unknown;

  @Allow()
  metodo: unknown;
}

/** `multipart/form-data`: el comprobante llega aparte, en el campo `comprobante`. */
export class RegistrarPagoDto {
  @Allow()
  idCambio: unknown;

  /** D-196: `MIXTO` si el resto va en efectivo (opcional). */
  @Allow()
  metodo?: unknown;

  @Allow()
  monto: unknown;

  @Allow()
  fecha: unknown;

  @Allow()
  referencia: unknown;
}

export class ConfirmarPagoDto {
  @Allow()
  verificado: unknown;
}

export class ResolverDevolucionDto {
  @Allow()
  resultado: unknown;
}

export class RechazarPagoDto {
  @Allow()
  motivo: unknown;
}
