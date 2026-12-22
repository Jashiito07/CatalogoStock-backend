import type { GeneradorId } from '../../../../compartido/aplicacion/generador-id.puerto.js';
import type { Reloj } from '../../../../compartido/aplicacion/reloj.puerto.js';
import type { UnidadDeTrabajo } from '../../../../compartido/aplicacion/unidad-trabajo.puerto.js';
import type { Dinero } from '../../../../compartido/dominio/dinero.js';
import { restriccionUnicaVioladaEn } from '../../../../compartido/infraestructura/errores-base-datos.js';
import type { ServicioAuditoria } from '../../../auditoria/index.js';
import {
  type EstadoPedido,
  type OyenteCancelacion,
  type Pedido,
  PedidoNoEncontradoError,
  puedeVer,
  TransicionNoPermitidaError,
} from '../../../pedidos/index.js';
import type { ActorAutenticado } from '../../../usuarios/index.js';
import type { CuentaBancaria } from '../../dominio/cuenta-bancaria.js';
import {
  CambioDuplicadoPagoError,
  ComprobanteDemasiadoGrandeError,
  ComprobanteNoAdmitidoError,
  PagoNoEncontradoError,
  SinCuentasBancariasError,
} from '../../dominio/errores-pagos.js';
import {
  detectarTipoComprobante,
  EXTENSION_COMPROBANTE,
  exigirVerificado,
  Pago,
  TAMANIO_MAXIMO_COMPROBANTE_BYTES,
  type TipoComprobante,
  validarFechaTransferencia,
  validarMetodo,
  validarMonto,
  validarMotivoRechazo,
  validarReferencia,
  validarResultadoDevolucion,
} from '../../dominio/pago.js';
import { validarIdCambio } from '../../dominio/validaciones.js';
import type {
  AlmacenComprobantes,
  ArchivoComprobante,
  CuentasBancariasRepositorio,
  PagoRepositorio,
  PedidosParaPagos,
} from '../puertos/pagos.puertos.js';

/** RF-PAG-02: estados en los que el Cliente ve los datos para transferir. */
const ESTADOS_CON_TRANSFERENCIA: readonly EstadoPedido[] = ['PENDIENTE_PAGO', 'PAGO_EN_REVISION', 'PAGO_RECHAZADO'];

/** D-189: tope de la lista de devoluciones por resolver. */
export const MAXIMO_DEVOLUCIONES = 50;

export interface PedidoConCuentas {
  pedido: Pedido;
  cuentas: CuentaBancaria[];
}

export interface DatosTransferencia {
  total: Dinero;
  cuentas: CuentaBancaria[];
}

export interface PedidoConPago {
  pedido: Pedido;
  pago: Pago;
}

export interface ResultadoRegistro extends PedidoConPago {
  /** `false` si el `idCambio` ya se había procesado (RNF-07). */
  creado: boolean;
}

export interface EntradaRegistroPago {
  idCambio: unknown;
  monto: unknown;
  fecha: unknown;
  referencia: unknown;
  contenido: Uint8Array;
}

export interface ArchivoDeComprobante extends ArchivoComprobante {
  tipo: TipoComprobante;
  idPago: string;
}

/**
 * Pagos por transferencia (F7, contrato pagos.md). Los cambios de estado del pedido pasan por el
 * servicio público de `pedidos` y su máquina de estados. **Un comprobante nunca confirma un pago
 * (RN-01):** registrar deja el pedido en Pago en revisión; solo el Vendedor confirma (RN-02).
 */
export class PagosCasoUso implements OyenteCancelacion {
  constructor(
    private readonly pedidos: PedidosParaPagos,
    private readonly pagos: PagoRepositorio,
    private readonly cuentas: CuentasBancariasRepositorio,
    private readonly almacen: AlmacenComprobantes,
    private readonly generadorId: GeneradorId,
    private readonly reloj: Reloj,
    private readonly unidadTrabajo: UnidadDeTrabajo,
    private readonly auditoria: ServicioAuditoria,
  ) {}

  /**
   * RF-PAG-01 / CA-24: el Cliente elige transferencia (Recibido o Pago rechazado → Pendiente de
   * pago, PA-05). Si ya está en Pendiente de pago, no cambia nada (idempotente). D-124: no con el
   * pedido en revisión.
   */
  elegirMetodo(actor: ActorAutenticado, idPedido: string, idCambio: unknown, metodo: unknown): Promise<PedidoConCuentas> {
    validarIdCambio(idCambio);
    validarMetodo(metodo);
    return this.unidadTrabajo.ejecutar(async () => {
      const pedido = await this.pedidoDelCliente(actor, idPedido, true);
      const cuentas = await this.cuentas.listar(pedido.idVendedor);
      pedido.exigirSinRevision();
      if (pedido.estado === 'PENDIENTE_PAGO') {
        pedido.exigirConPrecio(true);
        return { pedido, cuentas };
      }
      if (cuentas.length === 0) {
        throw new SinCuentasBancariasError();
      }
      const nuevo = await this.pedidos.cambiarEstado(pedido, 'PENDIENTE_PAGO', 'CLIENTE', actor.id);
      return { pedido: nuevo, cuentas };
    });
  }

  /** RF-PAG-02: total y cuentas, solo mientras hay un pago pendiente, en revisión o rechazado. */
  async transferencia(actor: ActorAutenticado, idPedido: string): Promise<DatosTransferencia> {
    const pedido = await this.pedidos.buscar(idPedido);
    if (pedido === null || !puedeVer(actor, pedido)) {
      throw new PedidoNoEncontradoError();
    }
    if (!ESTADOS_CON_TRANSFERENCIA.includes(pedido.estado)) {
      throw new TransicionNoPermitidaError(pedido.estado, 'PENDIENTE_PAGO');
    }
    if (pedido.estado !== 'PAGO_EN_REVISION') {
      // D-185: nadie transfiere un total al que le falta un precio.
      pedido.exigirConPrecio(actor.rol === 'CLIENTE');
      if (actor.rol === 'CLIENTE') {
        // D-124 (BE-05): tampoco mientras el Vendedor revisa el pedido.
        pedido.exigirSinRevision();
      }
    }
    return { total: pedido.total, cuentas: await this.cuentas.listar(pedido.idVendedor) };
  }

  /**
   * RF-PAG-03 / RF-PAG-04 / CA-25: monto, fecha, referencia y comprobante → Pago en revisión,
   * nunca confirmado (RN-01). Idempotente por `idCambio` (RNF-07). D-123: un monto distinto al
   * total se acepta con `montoCoincide: false`.
   */
  async registrar(actor: ActorAutenticado, idPedido: string, entrada: EntradaRegistroPago): Promise<ResultadoRegistro> {
    const idCambio = validarIdCambio(entrada.idCambio);
    const monto = validarMonto(entrada.monto);
    const referencia = validarReferencia(entrada.referencia);
    const tipo = this.validarComprobante(entrada.contenido);

    const repetido = await this.yaRegistrado(actor, idPedido, idCambio);
    if (repetido !== null) {
      return repetido;
    }

    const idPago = this.generadorId.generar();
    const nombreArchivo = `${idPago}.${EXTENSION_COMPROBANTE[tipo]}`;
    await this.almacen.guardar(nombreArchivo, entrada.contenido);
    try {
      return await this.unidadTrabajo.ejecutar(async () => {
        const pedido = await this.pedidoDelCliente(actor, idPedido, true);
        // D-124 (BE-05): no se paga un pedido que el Vendedor aún revisa.
        pedido.exigirSinRevision();
        const ahora = this.reloj.ahora();
        const fecha = validarFechaTransferencia(entrada.fecha, pedido.creadoEn, ahora);
        const pago = Pago.registrar({
          id: idPago,
          idPedido: pedido.id,
          idCliente: pedido.idCliente,
          idVendedor: pedido.idVendedor,
          idCambio,
          metodo: 'TRANSFERENCIA',
          monto,
          totalPedido: pedido.total,
          fecha,
          referencia,
          comprobante: { nombreArchivo, tipo, tamanioBytes: entrada.contenido.length },
          creadoEn: ahora,
        });
        const nuevo = await this.pedidos.cambiarEstado(pedido, 'PAGO_EN_REVISION', 'CLIENTE', actor.id, {
          idPago,
          montoCoincide: pago.montoCoincide,
        });
        await this.pagos.guardar(pago);
        return { pedido: nuevo, pago, creado: true };
      });
    } catch (error) {
      await this.almacen.eliminar(nombreArchivo);
      if (restriccionUnicaVioladaEn(error) === 'uq_pagos_id_cambio') {
        const otro = await this.yaRegistrado(actor, idPedido, idCambio);
        if (otro !== null) {
          return otro;
        }
      }
      throw error;
    }
  }

  /** RF-PAG-05: historial del pedido, del más nuevo al más viejo (PA-05). */
  async historial(actor: ActorAutenticado, idPedido: string): Promise<Pago[]> {
    const pedido = await this.pedidos.buscar(idPedido);
    if (pedido === null || !puedeVer(actor, pedido)) {
      throw new PedidoNoEncontradoError();
    }
    return this.pagos.listarDelPedido(pedido.id);
  }

  /** RNF-04: solo el Cliente dueño y el Vendedor abren el comprobante. */
  async comprobante(actor: ActorAutenticado, idPago: string): Promise<ArchivoDeComprobante> {
    const pago = await this.pagos.buscarPorId(idPago);
    if (pago === null || !pago.puedeVerlo(actor.id)) {
      throw new PagoNoEncontradoError();
    }
    const archivo = await this.almacen.abrir(pago.comprobante.nombreArchivo);
    if (archivo === null) {
      throw new PagoNoEncontradoError();
    }
    return { ...archivo, tipo: pago.comprobante.tipo, idPago: pago.id };
  }

  /** RN-02 / CA-26 / CA-03: el Vendedor verificó los fondos → Pago confirmado. */
  confirmar(actor: ActorAutenticado, idPago: string, verificado: unknown): Promise<PedidoConPago> {
    exigirVerificado(verificado);
    return this.revisar(actor, idPago, (pago, ahora) => ({
      pago: pago.confirmar(actor.id, ahora),
      hacia: 'PAGO_CONFIRMADO',
      detalle: { resultado: 'CONFIRMADO', montoCoincide: pago.montoCoincide },
    }));
  }

  /** CA-26: sin evidencia o con inconsistencias → Pago rechazado; el Cliente puede reintentar (PA-05). */
  rechazar(actor: ActorAutenticado, idPago: string, motivoEntrada: unknown): Promise<PedidoConPago> {
    const motivo = validarMotivoRechazo(motivoEntrada);
    return this.revisar(actor, idPago, (pago, ahora) => ({
      pago: pago.rechazar(actor.id, motivo, ahora),
      hacia: 'PAGO_RECHAZADO',
      detalle: { resultado: 'RECHAZADO' },
    }));
  }

  /** D-189: `pedidos` lo llama al cancelar, dentro de su transacción y con el pedido bloqueado. */
  async alCancelarPedido(idPedido: string): Promise<void> {
    for (const { id } of await this.pagos.listarDelPedido(idPedido)) {
      const pago = await this.pagos.bloquearPorId(id);
      const pendiente = pago?.alCancelarPedido();
      if (pendiente !== undefined && pendiente !== pago) {
        await this.pagos.guardar(pendiente);
      }
    }
  }

  /** D-189: pedidos cancelados cuyo dinero el Vendedor aún no resuelve. */
  async devolucionesPendientes(actor: ActorAutenticado): Promise<PedidoConPago[]> {
    const pagos = await this.pagos.devolucionesPendientes(actor.id, MAXIMO_DEVOLUCIONES);
    const resultado: PedidoConPago[] = [];
    for (const pago of pagos) {
      const pedido = await this.pedidos.buscar(pago.idPedido);
      if (pedido !== null) {
        resultado.push({ pedido, pago });
      }
    }
    return resultado;
  }

  /** D-189: el Vendedor deja constancia de que devolvió el dinero o de que nunca llegó. */
  async resolverDevolucion(actor: ActorAutenticado, idPago: string, resultadoEntrada: unknown): Promise<PedidoConPago> {
    const resultado = validarResultadoDevolucion(resultadoEntrada);
    const previo = await this.pagoDelVendedor(actor, idPago);
    return this.unidadTrabajo.ejecutar(async () => {
      const pedido = await this.pedidos.bloquear(previo.idPedido);
      const pago = await this.pagos.bloquearPorId(idPago);
      if (pedido === null || pago === null) {
        throw new PagoNoEncontradoError();
      }
      const resuelto = pago.resolverDevolucion(resultado, actor.id, this.reloj.ahora());
      await this.pagos.guardar(resuelto);
      await this.auditoria.registrar({
        accion: 'PAGO_VERIFICADO',
        idUsuario: actor.id,
        entidad: 'PAGO',
        idEntidad: pago.id,
        detalle: { idPedido: pedido.id, devolucion: resultado },
      });
      return { pedido, pago: resuelto };
    });
  }

  private async pagoDelVendedor(actor: ActorAutenticado, idPago: string): Promise<Pago> {
    const pago = await this.pagos.buscarPorId(idPago);
    if (pago === null || actor.rol !== 'VENDEDOR' || pago.idVendedor !== actor.id) {
      throw new PagoNoEncontradoError();
    }
    return pago;
  }

  private async revisar(
    actor: ActorAutenticado,
    idPago: string,
    decidir: (
      pago: Pago,
      ahora: Date,
    ) => { pago: Pago; hacia: EstadoPedido; detalle: Record<string, string | boolean> },
  ): Promise<PedidoConPago> {
    const previo = await this.pagoDelVendedor(actor, idPago);
    return this.unidadTrabajo.ejecutar(async () => {
      // Mismo orden de bloqueo que al registrar: primero el pedido, luego el pago.
      const pedido = await this.pedidos.bloquear(previo.idPedido);
      const pago = await this.pagos.bloquearPorId(idPago);
      if (pedido === null || pago === null) {
        throw new PagoNoEncontradoError();
      }
      const decision = decidir(pago, this.reloj.ahora());
      const nuevo = await this.pedidos.cambiarEstado(pedido, decision.hacia, 'VENDEDOR', actor.id);
      await this.pagos.guardar(decision.pago);
      await this.auditoria.registrar({
        accion: 'PAGO_VERIFICADO',
        idUsuario: actor.id,
        entidad: 'PAGO',
        idEntidad: pago.id,
        detalle: { idPedido: pedido.id, ...decision.detalle },
      });
      return { pedido: nuevo, pago: decision.pago };
    });
  }

  /** PA-13: hasta 5 MB y JPG, PNG o PDF por su contenido real. */
  private validarComprobante(contenido: Uint8Array): TipoComprobante {
    if (contenido.length > TAMANIO_MAXIMO_COMPROBANTE_BYTES) {
      throw new ComprobanteDemasiadoGrandeError();
    }
    const tipo = detectarTipoComprobante(contenido);
    if (tipo === null) {
      throw new ComprobanteNoAdmitidoError();
    }
    return tipo;
  }

  /** El pedido del Cliente que pregunta (404 si es ajeno, CA-19); `bloquear` dentro de una transacción. */
  private async pedidoDelCliente(actor: ActorAutenticado, idPedido: string, bloquear: boolean): Promise<Pedido> {
    const pedido = bloquear ? await this.pedidos.bloquear(idPedido) : await this.pedidos.buscar(idPedido);
    if (pedido === null || actor.rol !== 'CLIENTE' || !pedido.esDe(actor.id)) {
      throw new PedidoNoEncontradoError();
    }
    return pedido;
  }

  private async yaRegistrado(actor: ActorAutenticado, idPedido: string, idCambio: string): Promise<ResultadoRegistro | null> {
    const pago = await this.pagos.buscarPorIdCambio(idCambio);
    if (pago === null) {
      return null;
    }
    if (pago.idCliente !== actor.id || pago.idPedido !== idPedido.toLowerCase()) {
      throw new CambioDuplicadoPagoError();
    }
    const pedido = await this.pedidos.buscar(pago.idPedido);
    if (pedido === null) {
      throw new PedidoNoEncontradoError();
    }
    return { pedido, pago, creado: false };
  }
}
