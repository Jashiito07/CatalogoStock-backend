import { ConflictoError, ErrorDominio } from '../../../compartido/dominio/errores.js';

/** 404 `PEDIDO_NO_ENCONTRADO`: no existe o no es de quien pregunta (no revela cuál, CA-19). */
export class PedidoNoEncontradoError extends ErrorDominio {
  readonly categoria = 'NO_ENCONTRADO';

  constructor() {
    super('PEDIDO_NO_ENCONTRADO', 'El pedido no existe.');
  }
}

/** 409: la transición no está en la máquina de estados del DERCA (RNF-15). */
export class TransicionNoPermitidaError extends ConflictoError {
  constructor(desde: string | null, hacia: string) {
    super('TRANSICION_NO_PERMITIDA', 'El pedido no puede pasar a ese estado desde su estado actual.', {
      desde,
      hacia,
    });
  }
}

/** 409: solo se modifica en Recibido o Pendiente de pago (PA-06, D-116, CA-20). */
export class PedidoNoModificableError extends ConflictoError {
  constructor() {
    super(
      'PEDIDO_NO_MODIFICABLE',
      'Este pedido ya no se puede modificar: solo en Recibido o Pendiente de pago.',
    );
  }
}

/** 409: el `idCambio` ya lo usó otra cuenta o para otra operación (RNF-07). */
export class CambioDuplicadoError extends ConflictoError {
  constructor() {
    super('CAMBIO_DUPLICADO', 'Ese identificador de cambio ya se usó.');
  }
}

/** 409: con el pedido en revisión no se elige método de pago (D-124). */
export class PedidoEnRevisionError extends ConflictoError {
  constructor(mensaje = 'Tu vendedor está revisando tu pedido; podrás pagar cuando responda.') {
    super('PEDIDO_EN_REVISION', mensaje);
  }
}

/** 409: el pedido no tiene una revisión pendiente (RF-PED-08). */
export class PedidoSinRevisionError extends ConflictoError {
  constructor() {
    super('PEDIDO_SIN_REVISION', 'Este pedido no está en revisión.');
  }
}
