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

/**
 * 409 `LINEA_SIN_PRECIO` (BE-01, D-185): un producto sin precio del servidor no se paga ni se entrega. El
 * Vendedor lo quita o lo cambia por un código vigente.
 */
export class LineaSinPrecioError extends ConflictoError {
  constructor(nombres: readonly string[]) {
    super(
      'LINEA_SIN_PRECIO',
      `Sin precio: ${nombres.map((n) => `«${n}»`).join(', ')}. Primero quítalo o cámbialo por un código vigente.`,
    );
  }
}

/** 404: la línea no es de ese pedido (o ya se quitó). */
export class LineaNoEncontradaError extends ErrorDominio {
  readonly categoria = 'NO_ENCONTRADO';

  constructor() {
    super('LINEA_NO_ENCONTRADA', 'Ese producto ya no está en el pedido.');
  }
}

/** 409: el Vendedor solo quita o cambia productos sin precio; lo demás lo decide el Cliente (D-116). */
export class LineaConPrecioError extends ConflictoError {
  constructor() {
    super('LINEA_CON_PRECIO', 'Ese producto ya tiene precio: no se puede quitar ni cambiar aquí.');
  }
}

/** 409: el pedido quedaría vacío; corresponde cancelarlo. */
export class UnicaLineaError extends ConflictoError {
  constructor() {
    super('UNICA_LINEA', 'Es el único producto del pedido: cámbialo por otro código o cancela el pedido.');
  }
}

/** 409 (D-197): solo una encomienda lleva costo aparte. */
export class SinEncomiendaError extends ConflictoError {
  constructor() {
    super('SIN_ENCOMIENDA', 'Este pedido no va por encomienda.');
  }
}

/** 409: el código nuevo no se puede pedir en el catálogo vigente de la marca. */
export class CodigoNoDisponibleError extends ConflictoError {
  constructor(codigos: readonly string[]) {
    super(
      'CODIGO_NO_DISPONIBLE',
      codigos.length > 1
        ? `Los códigos ${codigos.join(' + ')} no forman un SET ni una oferta 2x1 del catálogo vigente de esa marca.`
        : `El código ${codigos.join('')} no se puede pedir solo en el catálogo vigente de esa marca.`,
    );
  }
}

/** 409: ese código ya está en otra línea del mismo pedido. */
export class CodigoRepetidoError extends ConflictoError {
  constructor() {
    super('CODIGO_REPETIDO', 'Ese código ya está en el pedido.');
  }
}

/** 409: el pedido no tiene una revisión pendiente (RF-PED-08). */
export class PedidoSinRevisionError extends ConflictoError {
  constructor() {
    super('PEDIDO_SIN_REVISION', 'Este pedido no está en revisión.');
  }
}

/**
 * 409 `FALTA_STOCK` (D-147, RN-17): no se avanza un pedido con unidades de entrega inmediata sin
 * apartar. El Vendedor suma el stock en Inventario cuando llega y vuelve a intentarlo.
 */
export class FaltaStockError extends ConflictoError {
  constructor(faltantes: readonly { nombre: string; faltan: number }[]) {
    const lista = faltantes.map((f) => `${f.faltan} de «${f.nombre}»`).join(', ');
    super(
      'FALTA_STOCK',
      `Faltan ${lista}. Súmalas en Inventario cuando lleguen y vuelve a intentarlo.`,
      { faltantes },
    );
  }
}
