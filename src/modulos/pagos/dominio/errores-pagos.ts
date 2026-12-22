import {
  ConflictoError,
  ContenidoDemasiadoGrandeError,
  ContenidoNoAdmitidoError,
  ErrorDominio,
} from '../../../compartido/dominio/errores.js';

/** 404 `PAGO_NO_ENCONTRADO`: no existe o no es de quien pregunta (no revela cuál, RNF-04). */
export class PagoNoEncontradoError extends ErrorDominio {
  readonly categoria = 'NO_ENCONTRADO';

  constructor() {
    super('PAGO_NO_ENCONTRADO', 'El pago no existe.');
  }
}

/** 409: el pago ya fue confirmado o rechazado (RF-PAG-06). */
export class PagoYaRevisadoError extends ConflictoError {
  constructor() {
    super('PAGO_YA_REVISADO', 'Este pago ya fue revisado.');
  }
}

/** 409 (D-189): ese pago no tiene una devolución por resolver. */
export class DevolucionNoPendienteError extends ConflictoError {
  constructor() {
    super('DEVOLUCION_NO_PENDIENTE', 'Este pago no tiene una devolución por resolver.');
  }
}

/** 409: el Vendedor todavía no registró cuentas para recibir transferencias (D-120). */
export class SinCuentasBancariasError extends ConflictoError {
  constructor() {
    super(
      'SIN_CUENTAS_BANCARIAS',
      'Tu vendedor todavía no registró una cuenta para transferencias. Escríbele para coordinar el pago.',
    );
  }
}

/** 409: el `idCambio` ya se usó para otro pedido o por otra cuenta (RNF-07). */
export class CambioDuplicadoPagoError extends ConflictoError {
  constructor() {
    super('CAMBIO_DUPLICADO', 'Ese identificador de cambio ya se usó.');
  }
}

/** 413 (PA-13): el comprobante supera los 5 MB. */
export class ComprobanteDemasiadoGrandeError extends ContenidoDemasiadoGrandeError {
  constructor() {
    super('ARCHIVO_DEMASIADO_GRANDE', 'El comprobante no puede superar los 5 MB.');
  }
}

/** 415 (PA-13): el comprobante no es JPG, PNG ni PDF según su contenido real. */
export class ComprobanteNoAdmitidoError extends ContenidoNoAdmitidoError {
  constructor() {
    super('TIPO_NO_ADMITIDO', 'El comprobante debe ser una foto JPG o PNG, o un PDF.');
  }
}
