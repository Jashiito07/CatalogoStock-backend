import { Inject, Injectable } from '@nestjs/common';
import { getRepositoryToken } from '@nestjs/typeorm';
import { IsNull, Not, type Repository } from 'typeorm';
import { repositorioEnCurso } from '../../../../compartido/infraestructura/unidad-trabajo.typeorm.js';
import type { FichaNueva, FidelidadRepositorio } from '../../aplicacion/puertos/fidelidad.puertos.js';
import { type EstadoPremio, FICHAS_POR_PREMIO, type Premio } from '../../dominio/fidelidad.js';
import {
  FichaFidelidadOrmEntity,
  PremioFidelidadOrmEntity,
  ProgramaFidelidadOrmEntity,
} from './fidelidad.orm-entity.js';

function aPremio(fila: PremioFidelidadOrmEntity): Premio {
  return {
    id: fila.id,
    idCliente: fila.idCliente,
    idVendedor: fila.idVendedor,
    estado: fila.estado as EstadoPremio,
    idPedido: fila.idPedido,
    creadoEn: fila.creadoEn,
    actualizadoEn: fila.actualizadoEn,
  };
}

/** Tablas `fidelidad_*` en PostgreSQL (FID). Dentro de una unidad de trabajo usa su transacción. */
@Injectable()
export class FidelidadRepositorioTypeorm implements FidelidadRepositorio {
  constructor(
    @Inject(getRepositoryToken(ProgramaFidelidadOrmEntity))
    private readonly repositorioProgramas: Repository<ProgramaFidelidadOrmEntity>,
    @Inject(getRepositoryToken(PremioFidelidadOrmEntity))
    private readonly repositorioPremios: Repository<PremioFidelidadOrmEntity>,
    @Inject(getRepositoryToken(FichaFidelidadOrmEntity))
    private readonly repositorioFichas: Repository<FichaFidelidadOrmEntity>,
  ) {}

  private get programas(): Repository<ProgramaFidelidadOrmEntity> {
    return repositorioEnCurso(this.repositorioProgramas);
  }
  private get premios(): Repository<PremioFidelidadOrmEntity> {
    return repositorioEnCurso(this.repositorioPremios);
  }
  private get fichas(): Repository<FichaFidelidadOrmEntity> {
    return repositorioEnCurso(this.repositorioFichas);
  }

  async programaActivo(idVendedor: string): Promise<boolean> {
    const fila = await this.programas.findOne({ where: { idVendedor } });
    return fila?.activo ?? true;
  }

  async guardarPrograma(idVendedor: string, activo: boolean, ahora: Date): Promise<void> {
    await this.programas.upsert({ idVendedor, activo, actualizadoEn: ahora }, ['idVendedor']);
  }

  contarFichasLibres(idCliente: string, idVendedor: string): Promise<number> {
    return this.fichas.count({ where: { idCliente, idVendedor, idPremio: IsNull() } });
  }

  async agregarFicha(ficha: FichaNueva): Promise<boolean> {
    // El pedido está bloqueado en la misma transacción: no hay dos entregas del mismo pedido a la vez.
    if (await this.fichas.exists({ where: { idPedido: ficha.idPedido } })) {
      return false;
    }
    await this.fichas.insert({ ...ficha, idPremio: null });
    return true;
  }

  async premioPendiente(idCliente: string, idVendedor: string): Promise<Premio | null> {
    const fila = await this.premios
      .createQueryBuilder('p')
      .setLock('pessimistic_write')
      .where('p.id_cliente = :idCliente AND p.id_vendedor = :idVendedor AND p.estado <> :usado', {
        idCliente,
        idVendedor,
        usado: 'USADO',
      })
      .getOne();
    return fila === null ? null : aPremio(fila);
  }

  async premioDePedido(idPedido: string): Promise<Premio | null> {
    const fila = await this.premios
      .createQueryBuilder('p')
      .setLock('pessimistic_write')
      .where('p.id_pedido = :idPedido', { idPedido })
      .getOne();
    return fila === null ? null : aPremio(fila);
  }

  async crearPremio(premio: Premio): Promise<void> {
    await this.premios.insert({ ...premio });
    const libres = await this.fichas.find({
      where: { idCliente: premio.idCliente, idVendedor: premio.idVendedor, idPremio: IsNull() },
      order: { creadoEn: 'ASC' },
      take: FICHAS_POR_PREMIO,
    });
    if (libres.length > 0) {
      await this.fichas.update(libres.map((f) => f.id), { idPremio: premio.id });
    }
  }

  async actualizarPremio(premio: Premio): Promise<void> {
    await this.premios.update(
      { id: premio.id, estado: Not('USADO') },
      { estado: premio.estado, idPedido: premio.idPedido, actualizadoEn: premio.actualizadoEn },
    );
  }
}
