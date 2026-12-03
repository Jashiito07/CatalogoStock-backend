import { Inject, Injectable } from '@nestjs/common';
import { getRepositoryToken } from '@nestjs/typeorm';
import { In, type Repository } from 'typeorm';
import {
  desplazamiento,
  type Pagina,
  type Paginacion,
} from '../../../../compartido/dominio/paginacion.js';
import { repositorioEnCurso } from '../../../../compartido/infraestructura/unidad-trabajo.typeorm.js';
import type { ExistenciaRepositorio } from '../../aplicacion/puertos/existencia.repositorio.js';
import { Existencia, type Movimiento } from '../../dominio/existencia.js';
import { ExistenciaOrmEntity } from './existencia.orm-entity.js';
import { MovimientoInventarioOrmEntity } from './movimiento-inventario.orm-entity.js';

function aDominio(fila: ExistenciaOrmEntity): Existencia {
  return Existencia.reconstituir({
    idProducto: fila.idProducto,
    cantidad: fila.cantidad,
    pendienteReposicion: fila.pendienteReposicion,
    fechaReposicion: fila.fechaReposicion,
    actualizadoEn: fila.actualizadoEn,
  });
}

function movimientoDe(fila: MovimientoInventarioOrmEntity): Movimiento {
  return {
    id: fila.id,
    idProducto: fila.idProducto,
    cantidadAnterior: fila.cantidadAnterior,
    cantidadNueva: fila.cantidadNueva,
    motivo: fila.motivo,
    nota: fila.nota,
    idUsuario: fila.idUsuario,
    creadoEn: fila.creadoEn,
  };
}

/** Adaptador TypeORM del puerto ExistenciaRepositorio (D-77). */
@Injectable()
export class ExistenciaRepositorioTypeorm implements ExistenciaRepositorio {
  constructor(
    @Inject(getRepositoryToken(ExistenciaOrmEntity))
    private readonly repositorioExistencias: Repository<ExistenciaOrmEntity>,
    @Inject(getRepositoryToken(MovimientoInventarioOrmEntity))
    private readonly repositorioMovimientos: Repository<MovimientoInventarioOrmEntity>,
  ) {}

  private get existencias(): Repository<ExistenciaOrmEntity> {
    return repositorioEnCurso(this.repositorioExistencias);
  }

  private get movimientos(): Repository<MovimientoInventarioOrmEntity> {
    return repositorioEnCurso(this.repositorioMovimientos);
  }

  async buscar(idProducto: string): Promise<Existencia | null> {
    const fila = await this.existencias.findOneBy({ idProducto });
    return fila ? aDominio(fila) : null;
  }

  async buscarPorProductos(
    idsProducto: readonly string[],
  ): Promise<Existencia[]> {
    if (idsProducto.length === 0) {
      return [];
    }
    const filas = await this.existencias.findBy({
      idProducto: In([...idsProducto]),
    });
    return filas.map(aDominio);
  }

  async guardar(existencia: Existencia): Promise<void> {
    await this.existencias.upsert(
      {
        idProducto: existencia.idProducto,
        cantidad: existencia.cantidad,
        pendienteReposicion: existencia.pendienteReposicion,
        fechaReposicion: existencia.fechaReposicion,
        actualizadoEn: existencia.actualizadoEn,
      },
      ['idProducto'],
    );
  }

  async registrarMovimiento(movimiento: Movimiento): Promise<void> {
    await this.movimientos.insert({
      id: movimiento.id,
      idProducto: movimiento.idProducto,
      cantidadAnterior: movimiento.cantidadAnterior,
      cantidadNueva: movimiento.cantidadNueva,
      motivo: movimiento.motivo,
      nota: movimiento.nota,
      idUsuario: movimiento.idUsuario,
      creadoEn: movimiento.creadoEn,
    });
  }

  async listarMovimientos(
    idProducto: string,
    paginacion: Paginacion,
  ): Promise<Pagina<Movimiento>> {
    const [filas, total] = await this.movimientos.findAndCount({
      where: { idProducto },
      order: { creadoEn: 'DESC', id: 'DESC' },
      skip: desplazamiento(paginacion),
      take: paginacion.tamanio,
    });
    return {
      elementos: filas.map(movimientoDe),
      pagina: paginacion.pagina,
      tamanio: paginacion.tamanio,
      total,
    };
  }
}
