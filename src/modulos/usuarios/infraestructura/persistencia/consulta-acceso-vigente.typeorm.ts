import { Inject, Injectable } from '@nestjs/common';
import { getRepositoryToken } from '@nestjs/typeorm';
import type { Repository } from 'typeorm';
import type {
  AccesoVigente,
  ConsultaAccesoVigente,
} from '../../aplicacion/puertos/consulta-acceso-vigente.puerto.js';
import { esRol } from '../../dominio/rol.js';
import { SesionOrmEntity } from './sesion.orm-entity.js';

/**
 * Adaptador TypeORM de ConsultaAccesoVigente (D-66). Une `sesiones` y
 * `usuarios` (las dos son del módulo usuarios) y usa los índices por familia
 * y por id de usuario.
 */
@Injectable()
export class ConsultaAccesoVigenteTypeorm implements ConsultaAccesoVigente {
  constructor(
    @Inject(getRepositoryToken(SesionOrmEntity))
    private readonly sesiones: Repository<SesionOrmEntity>,
  ) {}

  async accesoVigente(
    familia: string,
    idUsuario: string,
    ahora: Date,
  ): Promise<AccesoVigente | null> {
    const fila = await this.sesiones
      .createQueryBuilder('sesion')
      .innerJoin('sesion.usuario', 'usuario')
      .select('usuario.rol', 'rol')
      .addSelect('usuario.correo_verificado_en IS NOT NULL', 'verificado')
      .where('sesion.familia = :familia', { familia })
      .andWhere('sesion.id_usuario = :idUsuario', { idUsuario })
      .andWhere('sesion.fecha_revocacion IS NULL')
      .andWhere('sesion.fecha_vencimiento > :ahora', { ahora })
      .andWhere('usuario.activo = true')
      .andWhere('usuario.eliminado_en IS NULL')
      .limit(1)
      .getRawOne<{ rol: unknown; verificado: unknown }>();
    return fila !== undefined && esRol(fila.rol)
      ? { rol: fila.rol, correoVerificado: fila.verificado === true }
      : null;
  }
}
