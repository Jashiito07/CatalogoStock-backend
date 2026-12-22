import type { GeneradorId } from '../../../../compartido/aplicacion/generador-id.puerto.js';
import type { Reloj } from '../../../../compartido/aplicacion/reloj.puerto.js';
import type { UnidadDeTrabajo } from '../../../../compartido/aplicacion/unidad-trabajo.puerto.js';
import { errorDeCampo } from '../../../../compartido/dominio/error-campo.js';
import { restriccionUnicaVioladaEn } from '../../../../compartido/infraestructura/errores-base-datos.js';
import type { ServicioAuditoria } from '../../../auditoria/index.js';
import { CambioDuplicadoError } from '../../dominio/errores-pedidos.js';
import {
  type Destinatario,
  type LineaEntrada,
  type LineaPedido,
  numeroLegible,
  Pedido,
  porcentajePromocionDe,
  validarDestinatario,
  validarFechaDispositivo,
  validarIdCambio,
  validarLineas,
  validarNota,
} from '../../dominio/pedido.js';
import type {
  CambiosProcesados,
  CatalogosParaPedidos,
  CodigoParaPedido,
  Conflicto,
  ConflictosRepositorio,
  FidelidadParaPedidos,
  InventarioParaPedidos,
  MarcasParaPedidos,
  PedidoRepositorio,
  ProductoParaPedido,
  ProductosParaPedidos,
} from '../puertos/pedidos.puertos.js';
import { SIN_FIDELIDAD } from '../puertos/pedidos.puertos.js';

export interface DatosCrearPedido {
  idCliente: string;
  idCambio: unknown;
  creadoEnDispositivo: unknown;
  nota?: unknown;
  /** D-184: `{ nombre, telefono, ciudad }` de quien recibe, si es para otra persona. */
  destinatario?: unknown;
  lineas: unknown;
  /** FID (D-99): el Cliente quiere usar su premio de fidelidad en este pedido. */
  usarPremio?: unknown;
}

export interface ResultadoCrearPedido {
  pedido: Pedido;
  /** `false` si el `idCambio` ya se había procesado (reenvío, RNF-07). */
  creado: boolean;
}

export const MENSAJE_USAR_PREMIO = 'usarPremio debe ser verdadero o falso.';

function validarUsarPremio(valor: unknown): boolean {
  if (valor === undefined) {
    return false;
  }
  if (typeof valor !== 'boolean') {
    throw errorDeCampo('usarPremio', MENSAJE_USAR_PREMIO);
  }
  return valor;
}

export const MENSAJE_VENDEDORES = 'Todos los productos del pedido deben ser del mismo vendedor.';
export const MENSAJE_SIN_PRODUCTOS = 'Ningún producto del pedido está disponible.';
export const NOMBRE_NO_DISPONIBLE = 'Producto no disponible';

/** Una línea ya resuelta contra los datos del servidor, antes de reservar. */
interface LineaResuelta {
  entrada: LineaEntrada;
  idVendedor: string | null;
  nombre: string;
  /** D-182: lo que trae gratis según la revista. */
  regalo?: string | null;
  precio: LineaPedido['precioUnitario'];
  /** Para reservar (solo inmediata con producto válido). */
  producto: ProductoParaPedido | null;
  codigoNoVigente: boolean;
  /** D-137: revista en oferta 2x1 o SET de combinación (promoción del 2 %, D-173). */
  esOfertaRevista: boolean;
}

/** D-111: dos códigos forman un SET de combinación (mismo grupo y partes distintas). */
function formanSet(a: CodigoParaPedido, b: CodigoParaPedido): boolean {
  return (
    a.combinacion !== null &&
    b.combinacion !== null &&
    a.combinacion.grupo === b.combinacion.grupo &&
    a.combinacion.parte !== b.combinacion.parte
  );
}

/**
 * D-171: el 1.º y el 2.º de una oferta «2 X 1» (se pueden repetir). Solo se combinan productos de la
 * misma oferta: la misma página del catálogo y el mismo precio. Se cobra ese precio una sola vez.
 */
function formanDosPorUno(a: CodigoParaPedido, b: CodigoParaPedido): boolean {
  return (
    a.dosPorUno &&
    b.dosPorUno &&
    a.combinacion === null &&
    b.combinacion === null &&
    a.pagina === b.pagina &&
    a.precio.esIgualA(b.precio)
  );
}

/** Nombre de la línea: «2x1: Mango + Berry», «Set: A + B» o el del producto. */
function nombreDeLinea(codigos: readonly CodigoParaPedido[]): string {
  const nombres = codigos.map((c) => c.nombre).join(' + ');
  if (codigos.length < 2) return nombres;
  return codigos[0]?.combinacion === null ? `2x1: ${nombres}` : `Set: ${nombres}`;
}

/**
 * Crea un pedido desde el carrito (RF-PED-01; contrato pedidos.md). El servidor decide nombre,
 * precio, stock y estado (RN-07, RN-11): nunca confía en lo que envía el celular.
 *
 * - Idempotente por `idCambio` (RNF-07): un reenvío devuelve el mismo pedido.
 * - Entrega inmediata: reserva al recibir por orden de llegada (PA-02); si no alcanza, la línea
 *   queda `SIN_STOCK` y el pedido en revisión (D-113).
 * - Por encargo: verifica los códigos en el índice vigente; si no están, `CODIGO_NO_VIGENTE` (D-114).
 * - Precio distinto al visto: prevalece el del servidor y se registra el conflicto (PA-08).
 */
export class CrearPedidoCasoUso {
  constructor(
    private readonly pedidos: PedidoRepositorio,
    private readonly cambios: CambiosProcesados,
    private readonly conflictos: ConflictosRepositorio,
    private readonly productos: ProductosParaPedidos,
    private readonly marcas: MarcasParaPedidos,
    private readonly catalogos: CatalogosParaPedidos,
    private readonly inventario: InventarioParaPedidos,
    private readonly generadorId: GeneradorId,
    private readonly reloj: Reloj,
    private readonly unidadTrabajo: UnidadDeTrabajo,
    private readonly auditoria: ServicioAuditoria,
    private readonly fidelidad: FidelidadParaPedidos = SIN_FIDELIDAD,
  ) {}

  async ejecutar(datos: DatosCrearPedido): Promise<ResultadoCrearPedido> {
    const idCambio = validarIdCambio(datos.idCambio);
    const ahora = this.reloj.ahora();
    const creadoEnDispositivo = validarFechaDispositivo(datos.creadoEnDispositivo, ahora);
    const nota = validarNota(datos.nota);
    const destinatario = validarDestinatario(datos.destinatario);
    const lineas = validarLineas(datos.lineas);
    const usarPremio = validarUsarPremio(datos.usarPremio);

    const repetido = await this.yaProcesado(idCambio, datos.idCliente);
    if (repetido !== null) {
      return { pedido: repetido, creado: false };
    }
    const resueltas = await this.resolver(lineas);
    const vendedores = new Set(resueltas.map((l) => l.idVendedor).filter((v): v is string => v !== null));
    if (vendedores.size > 1) {
      throw errorDeCampo('lineas', MENSAJE_VENDEDORES);
    }
    const [idVendedor] = [...vendedores];
    if (idVendedor === undefined) {
      throw errorDeCampo('lineas', MENSAJE_SIN_PRODUCTOS);
    }

    try {
      const pedido = await this.unidadTrabajo.ejecutar(() =>
        this.recibir(idCambio, datos.idCliente, idVendedor, creadoEnDispositivo, { nota, destinatario }, resueltas, usarPremio),
      );
      return { pedido, creado: true };
    } catch (error) {
      // Dos envíos del mismo cambio a la vez: el segundo choca con la llave del primero y su
      // transacción se deshace entera (también sus reservas). Se devuelve el pedido del primero.
      if (restriccionUnicaVioladaEn(error) === 'pk_cambios_procesados') {
        const pedido = await this.yaProcesado(idCambio, datos.idCliente);
        if (pedido !== null) {
          return { pedido, creado: false };
        }
      }
      throw error;
    }
  }

  private async yaProcesado(idCambio: string, idCliente: string): Promise<Pedido | null> {
    const cambio = await this.cambios.buscar(idCambio);
    if (cambio === null) {
      return null;
    }
    if (cambio.idUsuario !== idCliente || cambio.tipo !== 'CREAR_PEDIDO') {
      throw new CambioDuplicadoError();
    }
    return this.pedidos.buscarPorId(cambio.idPedido);
  }

  /** Nombre, precio y vendedor de cada línea según el servidor (sin escribir nada). */
  private async resolver(lineas: readonly LineaEntrada[]): Promise<LineaResuelta[]> {
    const ids = lineas.flatMap((l) => (l.tipo === 'INMEDIATA' ? [l.productoId] : []));
    const productos = new Map((await this.productos.buscarPorIds(ids)).map((p) => [p.id, p]));
    const activas = await this.marcas.activas([...new Set([...productos.values()].map((p) => p.marcaId))]);
    const resueltas: LineaResuelta[] = [];
    for (const entrada of lineas) {
      if (entrada.tipo === 'INMEDIATA') {
        const producto = productos.get(entrada.productoId);
        const valido = producto !== undefined && activas.has(producto.marcaId);
        resueltas.push({
          entrada,
          idVendedor: valido ? producto.idVendedor : null,
          nombre: valido ? producto.nombre : NOMBRE_NO_DISPONIBLE,
          precio: valido ? producto.precio : null,
          producto: valido ? producto : null,
          codigoNoVigente: false,
          esOfertaRevista: false,
        });
        continue;
      }
      const encontrado = await this.catalogos.codigosParaPedido(entrada.catalogoId, entrada.codigos);
      const codigos = encontrado?.codigos ?? [];
      const [primero, segundo] = codigos;
      const valido =
        primero !== undefined &&
        codigos.length === entrada.codigos.length &&
        (segundo === undefined
          ? primero.combinacion === null
          : formanSet(primero, segundo) || formanDosPorUno(primero, segundo));
      const ordenados =
        valido && segundo !== undefined && primero.combinacion?.parte === 2 ? [segundo, primero] : codigos;
      resueltas.push({
        entrada,
        idVendedor: encontrado?.idVendedor ?? null,
        nombre: !valido
          ? `Código ${entrada.codigos.join(' + ')} (no vigente)`
          : nombreDeLinea(ordenados),
        regalo: valido ? ordenados.flatMap((c) => c.regalo ?? []).join(' + ').slice(0, 200) || null : null,
        precio: valido ? primero.precio : null,
        producto: null,
        codigoNoVigente: !valido,
        esOfertaRevista: valido && (ordenados.length > 1 || ordenados.some((c) => c.dosPorUno)),
      });
    }
    return resueltas;
  }

  /** Dentro de la transacción: número, reservas, pedido, cambio, conflictos y bitácora. */
  private async recibir(
    idCambio: string,
    idCliente: string,
    idVendedor: string,
    creadoEnDispositivo: Date,
    { nota, destinatario }: { nota: string | null; destinatario: Destinatario | null },
    resueltas: readonly LineaResuelta[],
    usarPremio: boolean,
  ): Promise<Pedido> {
    const ahora = this.reloj.ahora();
    const idPedido = this.generadorId.generar();
    const numero = await this.pedidos.siguienteNumero();
    const notaMovimiento = `Pedido ${numeroLegible(numero)}`;
    const conflictos: Conflicto[] = [];
    const conflicto = (tipo: Conflicto['tipo'], detalle: Record<string, unknown>): void => {
      conflictos.push({ id: this.generadorId.generar(), idPedido, tipo, detalle, creadoEn: ahora, resueltoEn: null });
    };

    const lineas: LineaPedido[] = [];
    for (const [posicion, linea] of resueltas.entries()) {
      const { entrada } = linea;
      let reservada = 0;
      if (linea.producto !== null && linea.producto.idVendedor === idVendedor) {
        reservada = await this.inventario.reservar({
          idProducto: linea.producto.id,
          idVendedor,
          cantidad: entrada.cantidad,
          idUsuario: idCliente,
          nota: notaMovimiento,
        });
      }
      const sinStock = entrada.tipo === 'INMEDIATA' && reservada < entrada.cantidad;
      const cambioPrecio = linea.precio !== null && !linea.precio.esIgualA(entrada.precioVisto);
      if (sinStock) {
        conflicto('STOCK', {
          ...(entrada.tipo === 'INMEDIATA' ? { productoId: entrada.productoId } : {}),
          solicitada: entrada.cantidad,
          reservada,
        });
      }
      if (linea.codigoNoVigente && entrada.tipo === 'ENCARGO') {
        conflicto('CODIGO', { catalogoId: entrada.catalogoId, codigos: entrada.codigos });
      }
      if (cambioPrecio) {
        conflicto('PRECIO', {
          posicion,
          precioVisto: entrada.precioVisto.aTexto(),
          precioServidor: linea.precio?.aTexto() ?? null,
        });
      }
      lineas.push({
        id: this.generadorId.generar(),
        posicion,
        tipo: entrada.tipo,
        productoId: entrada.tipo === 'INMEDIATA' ? entrada.productoId : null,
        catalogoId: entrada.tipo === 'ENCARGO' ? entrada.catalogoId : null,
        codigos: entrada.tipo === 'ENCARGO' ? [...entrada.codigos] : [],
        nombre: linea.nombre.slice(0, 200),
        regalo: linea.regalo ?? null,
        precioUnitario: linea.precio,
        cantidad: entrada.cantidad,
        cantidadReservada: reservada,
        senal: linea.codigoNoVigente ? 'CODIGO_NO_VIGENTE' : sinStock ? 'SIN_STOCK' : null,
        precioAnterior: cambioPrecio ? entrada.precioVisto : null,
        porcentajePromocion: porcentajePromocionDe(entrada.tipo, linea.precio !== null, linea.esOfertaRevista),
      });
    }

    // FID (D-99, RN-07): el servidor decide si hay un premio que usar; si no, el pedido sigue sin descuento.
    const idPremioFidelidad = usarPremio
      ? await this.fidelidad.reservarPremio(idCliente, idVendedor, idPedido, ahora)
      : null;
    const pedido = Pedido.recibir({
      idPremioFidelidad,
      id: idPedido,
      numero,
      idCliente,
      idVendedor,
      nota,
      destinatario,
      creadoEnDispositivo,
      creadoEn: ahora,
      lineas,
    });
    await this.pedidos.guardar(pedido);
    await this.cambios.registrar({ id: idCambio, idUsuario: idCliente, tipo: 'CREAR_PEDIDO', idPedido, creadoEn: ahora });
    if (conflictos.length > 0) {
      await this.conflictos.registrar(conflictos);
    }
    await this.auditoria.registrar({
      accion: 'PEDIDO_ESTADO_CAMBIADO',
      idUsuario: idCliente,
      entidad: 'PEDIDO',
      idEntidad: idPedido,
      detalle: { estadoAnterior: null, estadoNuevo: pedido.estado, enRevision: pedido.enRevision },
    });
    return pedido;
  }
}
