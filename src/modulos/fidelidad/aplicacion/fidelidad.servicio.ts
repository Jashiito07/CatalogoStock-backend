import type { GeneradorId } from '../../../compartido/aplicacion/generador-id.puerto.js';
import { devolver, ganaPremio, puedeSumarFicha, reservar, usar } from '../dominio/fidelidad.js';
import type { FidelidadRepositorio } from './puertos/fidelidad.puertos.js';

/**
 * Servicio público para el módulo `pedidos` (FID). Debe llamarse **dentro de la unidad de trabajo**
 * del pedido: así la ficha, el premio y el pedido se guardan juntos o no se guarda nada.
 */
export class FidelidadServicio {
  constructor(
    private readonly repositorio: FidelidadRepositorio,
    private readonly generadorId: GeneradorId,
  ) {}

  /**
   * D-99 / D-128: reserva el premio disponible del Cliente para el pedido. Devuelve su id, o `null`
   * si el programa está apagado o no hay premio disponible (el pedido sigue sin descuento, RN-07).
   */
  async reservarPremio(idCliente: string, idVendedor: string, idPedido: string, ahora: Date): Promise<string | null> {
    if (!(await this.repositorio.programaActivo(idVendedor))) {
      return null;
    }
    const premio = await this.repositorio.premioPendiente(idCliente, idVendedor);
    if (premio === null || premio.estado !== 'DISPONIBLE') {
      return null;
    }
    await this.repositorio.actualizarPremio(reservar(premio, idPedido, ahora));
    return premio.id;
  }

  /** D-100: el pedido se canceló; si había reservado un premio, vuelve al Cliente. */
  async devolverPremio(idPedido: string, ahora: Date): Promise<void> {
    const premio = await this.repositorio.premioDePedido(idPedido);
    if (premio !== null && premio.estado === 'RESERVADO') {
      await this.repositorio.actualizarPremio(devolver(premio, ahora));
    }
  }

  /**
   * D-98 / D-99 / D-127 / D-128: el pedido llegó a Entregado. El premio que usó queda usado; si el
   * programa está encendido, el pedido suma una ficha (si cabe) y, con el álbum lleno y sin otro
   * premio pendiente, se gana uno nuevo.
   */
  async alEntregar(idCliente: string, idVendedor: string, idPedido: string, ahora: Date): Promise<void> {
    const delPedido = await this.repositorio.premioDePedido(idPedido);
    if (delPedido !== null && delPedido.estado === 'RESERVADO') {
      await this.repositorio.actualizarPremio(usar(delPedido, ahora));
    }
    if (!(await this.repositorio.programaActivo(idVendedor))) {
      return;
    }
    let libres = await this.repositorio.contarFichasLibres(idCliente, idVendedor);
    if (puedeSumarFicha(libres)) {
      const sumada = await this.repositorio.agregarFicha({
        id: this.generadorId.generar(),
        idCliente,
        idVendedor,
        idPedido,
        creadoEn: ahora,
      });
      if (sumada) {
        libres += 1;
      }
    }
    const pendiente = await this.repositorio.premioPendiente(idCliente, idVendedor);
    if (ganaPremio(libres, pendiente)) {
      await this.repositorio.crearPremio({
        id: this.generadorId.generar(),
        idCliente,
        idVendedor,
        estado: 'DISPONIBLE',
        idPedido: null,
        creadoEn: ahora,
        actualizadoEn: ahora,
      });
    }
  }
}
