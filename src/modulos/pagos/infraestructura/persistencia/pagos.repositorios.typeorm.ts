import { Inject } from '@nestjs/common';
import { getRepositoryToken } from '@nestjs/typeorm';
import type { Repository } from 'typeorm';
import { Dinero } from '../../../../compartido/dominio/dinero.js';
import { repositorioEnCurso } from '../../../../compartido/infraestructura/unidad-trabajo.typeorm.js';
import type {
  CuentasBancariasRepositorio,
  PagoRepositorio,
} from '../../aplicacion/puertos/pagos.puertos.js';
import type { CuentaBancaria, TipoCuenta } from '../../dominio/cuenta-bancaria.js';
import { type Devolucion, type EstadoPago, type MetodoPago, Pago, type TipoComprobante } from '../../dominio/pago.js';
import { CuentaBancariaOrmEntity, PagoOrmEntity } from './pagos.orm-entity.js';

export class CuentasBancariasRepositorioTypeorm implements CuentasBancariasRepositorio {
  constructor(
    @Inject(getRepositoryToken(CuentaBancariaOrmEntity))
    private readonly repositorio: Repository<CuentaBancariaOrmEntity>,
  ) {}

  private get cuentas(): Repository<CuentaBancariaOrmEntity> {
    return repositorioEnCurso(this.repositorio);
  }

  async listar(idVendedor: string): Promise<CuentaBancaria[]> {
    const filas = await this.cuentas.find({ where: { idVendedor }, order: { orden: 'ASC' } });
    return filas.map((f) => ({
      id: f.id,
      idVendedor: f.idVendedor,
      orden: f.orden,
      banco: f.banco,
      tipo: f.tipo as TipoCuenta,
      numero: f.numero,
      titular: f.titular,
      identificacion: f.identificacion,
    }));
  }

  async reemplazar(idVendedor: string, cuentas: readonly CuentaBancaria[]): Promise<void> {
    await this.cuentas.delete({ idVendedor });
    if (cuentas.length > 0) {
      await this.cuentas.insert(cuentas.map((c) => this.cuentas.create({ ...c })));
    }
  }
}

function aDominio(fila: PagoOrmEntity): Pago {
  return Pago.reconstituir({
    id: fila.id,
    idPedido: fila.idPedido,
    idCliente: fila.idCliente,
    idVendedor: fila.idVendedor,
    idCambio: fila.idCambio,
    metodo: fila.metodo as MetodoPago,
    estado: fila.estado as EstadoPago,
    monto: Dinero.desdeTexto(fila.monto),
    totalPedido: Dinero.desdeTexto(fila.totalPedido),
    fecha: fila.fecha,
    referencia: fila.referencia,
    comprobante: {
      nombreArchivo: fila.archivoComprobante,
      tipo: fila.tipoComprobante as TipoComprobante,
      tamanioBytes: fila.tamanioComprobante,
    },
    motivoRechazo: fila.motivoRechazo,
    creadoEn: fila.creadoEn,
    revisadoPor: fila.revisadoPor,
    revisadoEn: fila.revisadoEn,
    devolucion: fila.devolucion as Devolucion | null,
    devolucionPor: fila.devolucionPor,
    devolucionEn: fila.devolucionEn,
  });
}

export class PagoRepositorioTypeorm implements PagoRepositorio {
  constructor(
    @Inject(getRepositoryToken(PagoOrmEntity))
    private readonly repositorio: Repository<PagoOrmEntity>,
  ) {}

  private get pagos(): Repository<PagoOrmEntity> {
    return repositorioEnCurso(this.repositorio);
  }

  async guardar(pago: Pago): Promise<void> {
    await this.pagos.save(
      this.pagos.create({
        id: pago.id,
        idPedido: pago.idPedido,
        idCliente: pago.idCliente,
        idVendedor: pago.idVendedor,
        idCambio: pago.idCambio,
        metodo: pago.metodo,
        estado: pago.estado,
        monto: pago.monto.aTexto(),
        totalPedido: pago.totalPedido.aTexto(),
        fecha: pago.fecha,
        referencia: pago.referencia,
        archivoComprobante: pago.comprobante.nombreArchivo,
        tipoComprobante: pago.comprobante.tipo,
        tamanioComprobante: pago.comprobante.tamanioBytes,
        motivoRechazo: pago.motivoRechazo,
        creadoEn: pago.creadoEn,
        revisadoPor: pago.revisadoPor,
        revisadoEn: pago.revisadoEn,
        devolucion: pago.devolucion,
        devolucionPor: pago.devolucionPor,
        devolucionEn: pago.devolucionEn,
      }),
    );
  }

  async buscarPorId(id: string): Promise<Pago | null> {
    const fila = await this.pagos.findOneBy({ id });
    return fila === null ? null : aDominio(fila);
  }

  async bloquearPorId(id: string): Promise<Pago | null> {
    const fila = await this.pagos.findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
    return fila === null ? null : aDominio(fila);
  }

  async buscarPorIdCambio(idCambio: string): Promise<Pago | null> {
    const fila = await this.pagos.findOneBy({ idCambio });
    return fila === null ? null : aDominio(fila);
  }

  async listarDelPedido(idPedido: string): Promise<Pago[]> {
    const filas = await this.pagos.find({ where: { idPedido }, order: { creadoEn: 'DESC', id: 'DESC' } });
    return filas.map(aDominio);
  }

  async devolucionesPendientes(idVendedor: string, maximo: number): Promise<Pago[]> {
    const filas = await this.pagos.find({
      where: { idVendedor, devolucion: 'PENDIENTE' },
      order: { creadoEn: 'ASC', id: 'ASC' },
      take: maximo,
    });
    return filas.map(aDominio);
  }
}
