import { Inject, Injectable } from '@nestjs/common';
import { getRepositoryToken } from '@nestjs/typeorm';
import { In, type Repository } from 'typeorm';
import { repositorioEnCurso } from '../../../../compartido/infraestructura/unidad-trabajo.typeorm.js';
import type { CatalogoRepositorio } from '../../aplicacion/puertos/catalogo.repositorio.js';
import type { Catalogo } from '../../dominio/catalogo.js';
import { CatalogoMapeador } from './catalogo.mapeador.js';
import { CatalogoOrmEntity } from './catalogo.orm-entity.js';

/** Adaptador TypeORM del puerto CatalogoRepositorio (tabla `catalogos`). */
@Injectable()
export class CatalogoRepositorioTypeorm implements CatalogoRepositorio {
  constructor(
    @Inject(getRepositoryToken(CatalogoOrmEntity))
    private readonly repositorio: Repository<CatalogoOrmEntity>,
  ) {}

  /** Tabla en la transacción en curso (UnidadDeTrabajo), si la hay. */
  private get filas(): Repository<CatalogoOrmEntity> {
    return repositorioEnCurso(this.repositorio);
  }

  async buscarPorId(id: string): Promise<Catalogo | null> {
    const fila = await this.filas.findOneBy({ id });
    return fila ? CatalogoMapeador.aDominio(fila) : null;
  }

  async bloquearPublicacion(idVendedor: string, marcaId: string): Promise<void> {
    // Candado de PostgreSQL hasta el fin de la transacción, por Vendedor y
    // marca: también cubre el caso en que todavía no hay ningún VIGENTE que
    // bloquear con `SELECT … FOR UPDATE`.
    await this.filas.query(
      `SELECT pg_advisory_xact_lock(hashtext('catalogos'), hashtext($1))`,
      [`${idVendedor}:${marcaId}`],
    );
  }

  async buscarVigente(
    idVendedor: string,
    marcaId: string,
  ): Promise<Catalogo | null> {
    const fila = await this.filas.findOneBy({
      idVendedor,
      marcaId,
      estado: 'VIGENTE',
    });
    return fila ? CatalogoMapeador.aDominio(fila) : null;
  }

  async listarPorVendedor(idVendedor: string): Promise<Catalogo[]> {
    const filas = await this.filas.find({
      where: { idVendedor },
      order: { creadoEn: 'DESC', id: 'ASC' },
    });
    return filas.map((fila) => CatalogoMapeador.aDominio(fila));
  }

  async listarVigentes(): Promise<Catalogo[]> {
    const filas = await this.filas.find({
      where: { estado: 'VIGENTE' },
      order: { creadoEn: 'DESC', id: 'ASC' },
    });
    return filas.map((fila) => CatalogoMapeador.aDominio(fila));
  }

  async insertar(catalogo: Catalogo): Promise<void> {
    await this.filas.insert(CatalogoMapeador.aPersistencia(catalogo));
  }

  async actualizarEstado(catalogo: Catalogo): Promise<void> {
    await this.filas.update(
      { id: catalogo.id },
      { estado: catalogo.estado, archivadoEn: catalogo.archivadoEn },
    );
  }

  async actualizarLectura(catalogo: Catalogo): Promise<void> {
    await this.filas.update({ id: catalogo.id }, { estadoLectura: catalogo.estadoLectura });
  }

  async actualizarPaginas(catalogo: Catalogo): Promise<void> {
    await this.filas.update(
      { id: catalogo.id },
      { estadoPaginas: catalogo.estadoPaginas, totalPaginas: catalogo.totalPaginas },
    );
  }

  /** D-119: catálogos VIGENTE con las páginas sin dibujar (al arrancar se retoman). */
  async listarConPaginasPendientes(): Promise<Catalogo[]> {
    const filas = await this.filas.find({
      where: { estado: 'VIGENTE', estadoPaginas: In(['PENDIENTE', 'PROCESANDO']) },
      order: { creadoEn: 'ASC', id: 'ASC' },
    });
    return filas.map((fila) => CatalogoMapeador.aDominio(fila));
  }

  async listarConLecturaPendiente(): Promise<Catalogo[]> {
    const filas = await this.filas.find({
      where: { estadoLectura: In(['PENDIENTE', 'PROCESANDO']) },
      order: { creadoEn: 'ASC', id: 'ASC' },
    });
    return filas.map((fila) => CatalogoMapeador.aDominio(fila));
  }

  async eliminar(id: string): Promise<boolean> {
    const resultado = await this.filas.delete({ id });
    return (resultado.affected ?? 0) > 0;
  }
}
