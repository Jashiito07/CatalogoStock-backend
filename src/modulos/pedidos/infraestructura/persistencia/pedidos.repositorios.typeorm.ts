import { Inject, Injectable } from '@nestjs/common';
import { getRepositoryToken } from '@nestjs/typeorm';
import { And, In, IsNull, LessThan, MoreThanOrEqual, Not, type Repository } from 'typeorm';
import { repositorioEnCurso } from '../../../../compartido/infraestructura/unidad-trabajo.typeorm.js';
import { Dinero } from '../../../../compartido/dominio/dinero.js';
import { desplazamiento, type Pagina, type Paginacion } from '../../../../compartido/dominio/paginacion.js';
import type { TipoEntrega } from '../../dominio/entrega.js';
import type { EstadoPedido } from '../../dominio/estado-pedido.js';
import {
  type CanceladoPor,
  type LineaPedido,
  Pedido,
  type SenalLinea,
  type TipoLinea,
} from '../../dominio/pedido.js';
import type {
  CambioProcesado,
  CambiosProcesados,
  Conflicto,
  ConflictoConPedido,
  ConflictosRepositorio,
  FiltroPedidos,
  PedidoRepositorio,
  TipoCambio,
  TipoConflicto,
} from '../../aplicacion/puertos/pedidos.puertos.js';
import {
  CambioProcesadoOrmEntity,
  ConflictoOrmEntity,
  LineaPedidoOrmEntity,
  PedidoOrmEntity,
} from './pedidos.orm-entity.js';

function dinero(texto: string | null): Dinero | null {
  return texto === null ? null : Dinero.desdeTexto(texto);
}

function aDominio(fila: PedidoOrmEntity, lineas: readonly LineaPedidoOrmEntity[]): Pedido {
  return Pedido.reconstituir({
    id: fila.id,
    numero: fila.numero,
    idCliente: fila.idCliente,
    idVendedor: fila.idVendedor,
    estado: fila.estado as EstadoPedido,
    enRevision: fila.enRevision,
    nota: fila.nota,
    destinatario:
      fila.destinatarioNombre !== null && fila.destinatarioTelefono !== null && fila.destinatarioCiudad !== null
        ? { nombre: fila.destinatarioNombre, telefono: fila.destinatarioTelefono, ciudad: fila.destinatarioCiudad }
        : null,
    entrega:
      fila.entrega === null
        ? null
        : {
            tipo: fila.entrega as TipoEntrega,
            direccion: fila.entregaDireccion,
            ubicacionPorWhatsapp: fila.entregaPorWhatsapp,
            destino: fila.entregaDestino,
            transporte: fila.entregaTransporte,
            costo: Dinero.desdeTexto(fila.costoEnvio),
            costoEncomienda: dinero(fila.costoEncomienda),
          },
    notaRevision: fila.notaRevision,
    creadoEnDispositivo: fila.creadoEnDispositivo,
    creadoEn: fila.creadoEn,
    actualizadoEn: fila.actualizadoEn,
    cancelacion:
      fila.canceladoPor !== null && fila.canceladoEn !== null
        ? { por: fila.canceladoPor as CanceladoPor, motivo: fila.motivoCancelacion, en: fila.canceladoEn }
        : null,
    entregadoEn: fila.entregadoEn,
    idPremioFidelidad: fila.idPremioFidelidad,
    lineas: lineas
      .toSorted((a, b) => a.posicion - b.posicion)
      .map(
        (l): LineaPedido => ({
          id: l.id,
          posicion: l.posicion,
          tipo: l.tipo as TipoLinea,
          productoId: l.idProducto,
          catalogoId: l.idCatalogo,
          marcaId: l.idMarca,
          codigos: l.codigos === null ? [] : l.codigos.split('+'),
          nombre: l.nombre,
          regalo: l.regalo,
          precioUnitario: dinero(l.precioUnitario),
          cantidad: l.cantidad,
          cantidadReservada: l.cantidadReservada,
          senal: l.senal as SenalLinea | null,
          precioAnterior: dinero(l.precioAnterior),
          porcentajePromocion: l.porcentajePromocion,
          promocionPorPares: l.promocionPorPares === true,
        }),
      ),
  });
}

/** Pedidos y líneas en PostgreSQL (F6). Dentro de una unidad de trabajo usa su transacción. */
@Injectable()
export class PedidoRepositorioTypeorm implements PedidoRepositorio {
  constructor(
    @Inject(getRepositoryToken(PedidoOrmEntity))
    private readonly repositorioPedidos: Repository<PedidoOrmEntity>,
    @Inject(getRepositoryToken(LineaPedidoOrmEntity))
    private readonly repositorioLineas: Repository<LineaPedidoOrmEntity>,
  ) {}

  private get pedidos(): Repository<PedidoOrmEntity> {
    return repositorioEnCurso(this.repositorioPedidos);
  }

  private get lineas(): Repository<LineaPedidoOrmEntity> {
    return repositorioEnCurso(this.repositorioLineas);
  }

  async siguienteNumero(): Promise<number> {
    const [fila] = (await this.pedidos.query(`SELECT nextval('pedidos_numero_seq')::int AS numero`)) as {
      numero: number;
    }[];
    return Number(fila?.numero);
  }

  async guardar(pedido: Pedido): Promise<void> {
    await this.pedidos.save(
      this.pedidos.create({
        id: pedido.id,
        numero: pedido.numero,
        idCliente: pedido.idCliente,
        idVendedor: pedido.idVendedor,
        estado: pedido.estado,
        enRevision: pedido.enRevision,
        nota: pedido.nota,
        destinatarioNombre: pedido.destinatario?.nombre ?? null,
        destinatarioTelefono: pedido.destinatario?.telefono ?? null,
        destinatarioCiudad: pedido.destinatario?.ciudad ?? null,
        entrega: pedido.entrega?.tipo ?? null,
        entregaDireccion: pedido.entrega?.direccion ?? null,
        entregaPorWhatsapp: pedido.entrega?.ubicacionPorWhatsapp ?? false,
        entregaDestino: pedido.entrega?.destino ?? null,
        entregaTransporte: pedido.entrega?.transporte ?? null,
        costoEnvio: pedido.costoEnvio.aTexto(),
        costoEncomienda: pedido.entrega?.costoEncomienda?.aTexto() ?? null,
        notaRevision: pedido.notaRevision,
        creadoEnDispositivo: pedido.creadoEnDispositivo,
        creadoEn: pedido.creadoEn,
        actualizadoEn: pedido.actualizadoEn,
        canceladoPor: pedido.cancelacion?.por ?? null,
        motivoCancelacion: pedido.cancelacion?.motivo ?? null,
        canceladoEn: pedido.cancelacion?.en ?? null,
        entregadoEn: pedido.entregadoEn,
        idPremioFidelidad: pedido.idPremioFidelidad,
        descuentoFidelidad: pedido.descuentoFidelidad.aTexto(),
      }),
    );
    await this.lineas.delete({ idPedido: pedido.id });
    if (pedido.lineas.length > 0) {
      await this.lineas.insert(
        pedido.lineas.map((l) => ({
          id: l.id,
          idPedido: pedido.id,
          posicion: l.posicion,
          tipo: l.tipo,
          idProducto: l.productoId,
          idCatalogo: l.catalogoId,
          idMarca: l.marcaId ?? null,
          codigos: l.tipo === 'ENCARGO' ? l.codigos.join('+') : null,
          nombre: l.nombre,
          regalo: l.regalo ?? null,
          precioUnitario: l.precioUnitario?.aTexto() ?? null,
          cantidad: l.cantidad,
          cantidadReservada: l.cantidadReservada,
          senal: l.senal,
          precioAnterior: l.precioAnterior?.aTexto() ?? null,
          porcentajePromocion: l.porcentajePromocion,
          promocionPorPares: l.promocionPorPares === true,
        })),
      );
    }
  }

  async buscarPorId(id: string): Promise<Pedido | null> {
    const fila = await this.pedidos.findOneBy({ id });
    return fila === null ? null : aDominio(fila, await this.lineas.findBy({ idPedido: id }));
  }

  async bloquearPorId(id: string): Promise<Pedido | null> {
    const fila = await this.pedidos.findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
    return fila === null ? null : aDominio(fila, await this.lineas.findBy({ idPedido: id }));
  }

  async borrarDatosPersonales(idCliente: string): Promise<void> {
    await this.pedidos.update(
      { idCliente },
      {
        nota: null,
        destinatarioNombre: null,
        destinatarioTelefono: null,
        destinatarioCiudad: null,
        entregaDireccion: null,
        entregaDestino: null,
        entregaTransporte: null,
      },
    );
    await this.pedidos.update({ idCliente, canceladoPor: 'CLIENTE' }, { motivoCancelacion: null });
  }

  async entregadosEntre(idVendedor: string, desde: Date, hasta: Date): Promise<Pedido[]> {
    const filas = await this.pedidos.find({
      where: { idVendedor, estado: 'ENTREGADO', entregadoEn: And(MoreThanOrEqual(desde), LessThan(hasta)) },
      order: { entregadoEn: 'ASC', numero: 'ASC' },
    });
    const lineas = new Map<string, LineaPedidoOrmEntity[]>(filas.map((f) => [f.id, []]));
    if (filas.length > 0) {
      for (const linea of await this.lineas.findBy({ idPedido: In([...lineas.keys()]) })) {
        lineas.get(linea.idPedido)?.push(linea);
      }
    }
    return filas.map((f) => aDominio(f, lineas.get(f.id) ?? []));
  }

  async primeraEntrega(idVendedor: string): Promise<Date | null> {
    const fila = await this.pedidos.findOne({
      where: { idVendedor, entregadoEn: Not(IsNull()) },
      order: { entregadoEn: 'ASC' },
    });
    return fila?.entregadoEn ?? null;
  }

  async listar(filtro: FiltroPedidos, paginacion: Paginacion): Promise<Pagina<Pedido>> {
    const [filas, total] = await this.pedidos.findAndCount({
      where: {
        ...(filtro.idCliente === undefined ? {} : { idCliente: filtro.idCliente }),
        ...(filtro.idVendedor === undefined ? {} : { idVendedor: filtro.idVendedor }),
        ...(filtro.estado === undefined ? {} : { estado: filtro.estado }),
        ...(filtro.enRevision === undefined ? {} : { enRevision: filtro.enRevision }),
      },
      order: { creadoEn: 'DESC', numero: 'DESC' },
      skip: desplazamiento(paginacion),
      take: paginacion.tamanio,
    });
    const lineas =
      filas.length === 0 ? [] : await this.lineas.findBy({ idPedido: In(filas.map((f) => f.id)) });
    return {
      elementos: filas.map((f) => aDominio(f, lineas.filter((l) => l.idPedido === f.id))),
      pagina: paginacion.pagina,
      tamanio: paginacion.tamanio,
      total,
    };
  }
}

@Injectable()
export class CambiosProcesadosTypeorm implements CambiosProcesados {
  constructor(
    @Inject(getRepositoryToken(CambioProcesadoOrmEntity))
    private readonly repositorio: Repository<CambioProcesadoOrmEntity>,
  ) {}

  private get filas(): Repository<CambioProcesadoOrmEntity> {
    return repositorioEnCurso(this.repositorio);
  }

  async buscar(id: string): Promise<CambioProcesado | null> {
    const fila = await this.filas.findOneBy({ id });
    return fila === null ? null : { ...fila, tipo: fila.tipo as TipoCambio };
  }

  async registrar(cambio: CambioProcesado): Promise<void> {
    await this.filas.insert(cambio);
  }
}

@Injectable()
export class ConflictosRepositorioTypeorm implements ConflictosRepositorio {
  constructor(
    @Inject(getRepositoryToken(ConflictoOrmEntity))
    private readonly repositorio: Repository<ConflictoOrmEntity>,
  ) {}

  private get filas(): Repository<ConflictoOrmEntity> {
    return repositorioEnCurso(this.repositorio);
  }

  async registrar(conflictos: readonly Conflicto[]): Promise<void> {
    await this.filas.save(conflictos.map((c) => this.filas.create({ ...c })));
  }

  async resolverDelPedido(idPedido: string, ahora: Date): Promise<void> {
    await this.filas.update({ idPedido, resueltoEn: IsNull() }, { resueltoEn: ahora });
  }

  async listarDelVendedor(
    idVendedor: string,
    filtro: { resueltos: boolean },
    paginacion: Paginacion,
  ): Promise<Pagina<ConflictoConPedido>> {
    const consulta = this.filas
      .createQueryBuilder('conflicto')
      .innerJoin(PedidoOrmEntity, 'pedido', 'pedido.id = conflicto.id_pedido')
      .select(['conflicto.id', 'conflicto.idPedido', 'conflicto.tipo', 'conflicto.detalle', 'conflicto.creadoEn', 'conflicto.resueltoEn'])
      .addSelect('pedido.numero', 'numero')
      .where('pedido.id_vendedor = :idVendedor', { idVendedor })
      .andWhere(filtro.resueltos ? 'conflicto.resuelto_en IS NOT NULL' : 'conflicto.resuelto_en IS NULL')
      .orderBy('conflicto.creado_en', 'DESC')
      .offset(desplazamiento(paginacion))
      .limit(paginacion.tamanio);
    const [{ entities, raw }, total] = await Promise.all([consulta.getRawAndEntities(), consulta.getCount()]);
    return {
      elementos: entities.map((c, i) => ({
        ...c,
        tipo: c.tipo as TipoConflicto,
        numero: Number((raw[i] as { numero: number }).numero),
      })),
      pagina: paginacion.pagina,
      tamanio: paginacion.tamanio,
      total,
    };
  }
}

