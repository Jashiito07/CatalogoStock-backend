import { Inject, Injectable } from '@nestjs/common';
import { getRepositoryToken } from '@nestjs/typeorm';
import {
  type EntityManager,
  In,
  IsNull,
  LessThan,
  MoreThan,
  type Repository,
} from 'typeorm';
import {
  hayTransaccionEnCurso,
  repositorioEnCurso,
} from '../../../../compartido/infraestructura/unidad-trabajo.typeorm.js';
import type {
  CodigoRecuperacionRepositorio,
  LimiteEmision,
  ResultadoEmision,
} from '../../aplicacion/puertos/codigo-recuperacion.repositorio.js';
import {
  type CodigoRecuperacion,
  finVentanaEnvios,
  INTENTOS_MAXIMOS_CODIGO,
  type PropositoCodigo,
  propositosDelGrupo,
} from '../../dominio/codigo-recuperacion.js';
import { CodigoRecuperacionMapeador } from './codigo-recuperacion.mapeador.js';
import { CodigoRecuperacionOrmEntity } from './codigo-recuperacion.orm-entity.js';

/** Adaptador TypeORM del puerto CodigoRecuperacionRepositorio (tabla `codigos_recuperacion`). */
@Injectable()
export class CodigoRecuperacionRepositorioTypeorm implements CodigoRecuperacionRepositorio {
  constructor(
    @Inject(getRepositoryToken(CodigoRecuperacionOrmEntity))
    private readonly repositorio: Repository<CodigoRecuperacionOrmEntity>,
  ) {}

  /** Tabla en la transacción en curso (UnidadDeTrabajo), si la hay. */
  private get filas(): Repository<CodigoRecuperacionOrmEntity> {
    return repositorioEnCurso(this.repositorio);
  }

  /** Ejecuta en la transacción en curso o, si no hay ninguna, en una propia. */
  private enTransaccion<T>(
    trabajo: (manejador: EntityManager) => Promise<T>,
  ): Promise<T> {
    return hayTransaccionEnCurso()
      ? trabajo(this.filas.manager)
      : this.repositorio.manager.transaction(trabajo);
  }

  /**
   * Bloquea la fila del usuario en `usuarios` (`FOR UPDATE`) para que dos
   * emisiones simultáneas no choquen con el índice único parcial ni se salten
   * el límite: la segunda espera, cuenta los códigos ya guardados, invalida el
   * pendiente de la primera y guarda el suyo.
   */
  emitir(
    nuevo: CodigoRecuperacion,
    ahora: Date,
    limite?: LimiteEmision,
  ): Promise<ResultadoEmision> {
    return this.enTransaccion(async (manejador) => {
      await manejador.query('SELECT 1 FROM usuarios WHERE id = $1 FOR UPDATE', [
        nuevo.idUsuario,
      ]);
      if (limite !== undefined) {
        const recientes = await manejador.find(CodigoRecuperacionOrmEntity, {
          select: { fechaCreacion: true },
          where: {
            idUsuario: nuevo.idUsuario,
            proposito: nuevo.proposito,
            fechaCreacion: MoreThan(limite.desde),
          },
          order: { fechaCreacion: 'ASC' },
        });
        if (recientes.length >= limite.maximo) {
          // Se libera un envío cuando vence el más antiguo que sobra.
          const quePasaAExpirar = recientes[recientes.length - limite.maximo];
          return {
            emitido: false,
            disponibleEn: finVentanaEnvios(quePasaAExpirar.fechaCreacion),
          };
        }
      }
      await manejador.update(
        CodigoRecuperacionOrmEntity,
        {
          idUsuario: nuevo.idUsuario,
          proposito: In([...propositosDelGrupo(nuevo.proposito)]),
          fechaUso: IsNull(),
          fechaInvalidacion: IsNull(),
        },
        { fechaInvalidacion: ahora },
      );
      await manejador.insert(
        CodigoRecuperacionOrmEntity,
        CodigoRecuperacionMapeador.aPersistencia(nuevo),
      );
      return { emitido: true };
    });
  }

  /** `pessimistic_write` exige una transacción: TypeORM falla si no la hay. */
  async buscarUltimoParaActualizar(
    idUsuario: string,
    propositos: readonly PropositoCodigo[],
  ): Promise<CodigoRecuperacion | null> {
    const fila = await this.filas.findOne({
      where: { idUsuario, proposito: In([...propositos]) },
      // `id` desempata dos códigos creados en el mismo instante.
      order: { fechaCreacion: 'DESC', id: 'DESC' },
      lock: { mode: 'pessimistic_write' },
    });
    return fila ? CodigoRecuperacionMapeador.aDominio(fila) : null;
  }

  async guardar(codigo: CodigoRecuperacion): Promise<void> {
    await this.filas.update(
      { id: codigo.id },
      {
        fechaUso: codigo.usadoEn,
        fechaInvalidacion: codigo.invalidadoEn,
        intentosFallidos: codigo.intentosFallidos,
      },
    );
  }

  async eliminarDeUsuario(idUsuario: string): Promise<number> {
    const resultado = await this.filas.delete({ idUsuario });
    return resultado.affected ?? 0;
  }

  async eliminarAntiguos(antesDe: Date): Promise<number> {
    const resultado = await this.repositorio
      .createQueryBuilder()
      .delete()
      .from(CodigoRecuperacionOrmEntity)
      .where(
        'fecha_vencimiento < :antesDe OR fecha_uso < :antesDe OR fecha_invalidacion < :antesDe',
        { antesDe },
      )
      .execute();
    return resultado.affected ?? 0;
  }

  async vencimientosVigentes(
    idsUsuarios: readonly string[],
    ahora: Date,
  ): Promise<ReadonlyMap<string, Date>> {
    if (idsUsuarios.length === 0) {
      return new Map();
    }
    const filas = await this.filas.find({
      select: { idUsuario: true, fechaVencimiento: true },
      where: {
        idUsuario: In([...idsUsuarios]),
        proposito: 'RECUPERACION_ASISTIDA',
        fechaUso: IsNull(),
        fechaInvalidacion: IsNull(),
        fechaVencimiento: MoreThan(ahora),
        intentosFallidos: LessThan(INTENTOS_MAXIMOS_CODIGO),
      },
    });
    return new Map(
      filas.map((fila) => [fila.idUsuario, fila.fechaVencimiento]),
    );
  }
}
