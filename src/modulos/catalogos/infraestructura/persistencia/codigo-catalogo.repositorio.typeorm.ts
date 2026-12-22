import { Inject, Injectable } from '@nestjs/common';
import { getRepositoryToken } from '@nestjs/typeorm';
import { In, type Repository } from 'typeorm';
import { Dinero } from '../../../../compartido/dominio/dinero.js';
import { repositorioEnCurso } from '../../../../compartido/infraestructura/unidad-trabajo.typeorm.js';
import type {
  CodigoCatalogoRepositorio,
  ConteoCodigos,
} from '../../aplicacion/puertos/codigo-catalogo.repositorio.js';
import { CodigoCatalogo } from '../../dominio/codigo-catalogo.js';
import { CodigoCatalogoOrmEntity } from './codigo-catalogo.orm-entity.js';

/** `numeric` llega como «39.00» o «39»; siempre se devuelve con 2 decimales. */
function dinero(texto: string | null): string | null {
  return texto === null ? null : Dinero.desdeTexto(texto).aTexto();
}

function aDominio(fila: CodigoCatalogoOrmEntity): CodigoCatalogo {
  return CodigoCatalogo.reconstituir({
    id: fila.id,
    idCatalogo: fila.idCatalogo,
    codigo: fila.codigo,
    nombre: fila.nombre,
    precio: dinero(fila.precio),
    precioNormal: dinero(fila.precioNormal),
    pagina: fila.pagina,
    advertencias: fila.advertencias ?? [],
    corregido: fila.corregido,
    combinacion:
      fila.grupoCombinacion !== null && (fila.parteCombinacion === 1 || fila.parteCombinacion === 2)
        ? { grupo: fila.grupoCombinacion, parte: fila.parteCombinacion }
        : null,
    zona:
      fila.zonaX !== null && fila.zonaY !== null && fila.zonaAncho !== null && fila.zonaAlto !== null
        ? { x: Number(fila.zonaX), y: Number(fila.zonaY), ancho: Number(fila.zonaAncho), alto: Number(fila.zonaAlto) }
        : null,
    descripcion: fila.descripcion ?? null,
    color: fila.color ?? null,
    recorte:
      fila.recorteX !== null && fila.recorteY !== null && fila.recorteAncho !== null && fila.recorteAlto !== null
        ? {
            x: Number(fila.recorteX),
            y: Number(fila.recorteY),
            ancho: Number(fila.recorteAncho),
            alto: Number(fila.recorteAlto),
          }
        : null,
    ubicaciones: (fila.ubicaciones ?? []).map((u) => ({
      pagina: u.pagina,
      zona: u.zona ?? null,
      recorte: u.recorte ?? null,
      ...(u.botonFijo === true ? { botonFijo: true as const } : {}),
    })),
    botonFijo: fila.botonFijo === true,
    muestra: fila.muestra ?? null,
    foto: fila.foto ?? null,
  });
}

function aPersistencia(codigo: CodigoCatalogo): CodigoCatalogoOrmEntity {
  const fila = new CodigoCatalogoOrmEntity();
  fila.id = codigo.id;
  fila.idCatalogo = codigo.idCatalogo;
  fila.codigo = codigo.codigo;
  fila.nombre = codigo.nombre;
  fila.precio = codigo.precio;
  fila.precioNormal = codigo.precioNormal;
  fila.pagina = codigo.pagina;
  fila.advertencias = codigo.advertencias;
  fila.corregido = codigo.corregido;
  fila.grupoCombinacion = codigo.combinacion?.grupo ?? null;
  fila.parteCombinacion = codigo.combinacion?.parte ?? null;
  const zona = codigo.zona;
  fila.zonaX = zona === null ? null : zona.x.toFixed(2);
  fila.zonaY = zona === null ? null : zona.y.toFixed(2);
  fila.zonaAncho = zona === null ? null : zona.ancho.toFixed(2);
  fila.zonaAlto = zona === null ? null : zona.alto.toFixed(2);
  fila.descripcion = codigo.descripcion;
  fila.color = codigo.color;
  const recorte = codigo.recorte;
  fila.recorteX = recorte === null ? null : recorte.x.toFixed(2);
  fila.recorteY = recorte === null ? null : recorte.y.toFixed(2);
  fila.recorteAncho = recorte === null ? null : recorte.ancho.toFixed(2);
  fila.recorteAlto = recorte === null ? null : recorte.alto.toFixed(2);
  fila.ubicaciones = codigo.ubicaciones;
  fila.botonFijo = codigo.botonFijo;
  fila.muestra = codigo.muestra;
  fila.foto = codigo.foto;
  return fila;
}

/** Inserciones por lotes: un catálogo trae cientos de códigos. */
const TAMANIO_LOTE = 200;

/** Adaptador TypeORM del índice de códigos (tabla `catalogo_codigos`, D-91). */
@Injectable()
export class CodigoCatalogoRepositorioTypeorm implements CodigoCatalogoRepositorio {
  constructor(
    @Inject(getRepositoryToken(CodigoCatalogoOrmEntity))
    private readonly repositorio: Repository<CodigoCatalogoOrmEntity>,
  ) {}

  private get filas(): Repository<CodigoCatalogoOrmEntity> {
    return repositorioEnCurso(this.repositorio);
  }

  async reemplazar(idCatalogo: string, codigos: readonly CodigoCatalogo[]): Promise<void> {
    await this.filas.delete({ idCatalogo });
    for (let inicio = 0; inicio < codigos.length; inicio += TAMANIO_LOTE) {
      await this.filas.insert(codigos.slice(inicio, inicio + TAMANIO_LOTE).map(aPersistencia));
    }
  }

  async listar(idCatalogo: string): Promise<CodigoCatalogo[]> {
    const filas = await this.filas.find({
      where: { idCatalogo },
      order: { pagina: 'ASC', codigo: 'ASC' },
    });
    return filas.map(aDominio);
  }

  async buscarPorCodigo(idCatalogo: string, codigo: string): Promise<CodigoCatalogo | null> {
    const fila = await this.filas.findOneBy({ idCatalogo, codigo });
    return fila ? aDominio(fila) : null;
  }

  async buscarPorId(idCatalogo: string, id: string): Promise<CodigoCatalogo | null> {
    const fila = await this.filas.findOneBy({ idCatalogo, id });
    return fila ? aDominio(fila) : null;
  }

  async actualizar(codigo: CodigoCatalogo): Promise<void> {
    await this.filas.update(
      { id: codigo.id, idCatalogo: codigo.idCatalogo },
      {
        nombre: codigo.nombre,
        descripcion: codigo.descripcion,
        precio: codigo.precio,
        precioNormal: codigo.precioNormal,
        advertencias: codigo.advertencias,
        corregido: codigo.corregido,
        // D-119, parte F: el Vendedor puede mover o quitar el botón «Pedir».
        zonaX: codigo.zona === null ? null : codigo.zona.x.toFixed(2),
        zonaY: codigo.zona === null ? null : codigo.zona.y.toFixed(2),
        zonaAncho: codigo.zona === null ? null : codigo.zona.ancho.toFixed(2),
        zonaAlto: codigo.zona === null ? null : codigo.zona.alto.toFixed(2),
        // REV2: color del tono y recorte de la foto (D-130, D-131).
        color: codigo.color,
        recorteX: codigo.recorte === null ? null : codigo.recorte.x.toFixed(2),
        recorteY: codigo.recorte === null ? null : codigo.recorte.y.toFixed(2),
        recorteAncho: codigo.recorte === null ? null : codigo.recorte.ancho.toFixed(2),
        recorteAlto: codigo.recorte === null ? null : codigo.recorte.alto.toFixed(2),
        // D-138: recortes de las otras páginas donde aparece.
        ubicaciones: codigo.ubicaciones,
        // D-167: el botón queda fijo donde lo dejó el Vendedor.
        botonFijo: codigo.botonFijo,
        // D-172: la foto del tono para su círculo.
        muestra: codigo.muestra,
        // D-187: la foto que subió el Vendedor.
        foto: codigo.foto,
      },
    );
  }

  async contar(idsCatalogo: readonly string[]): Promise<Map<string, ConteoCodigos>> {
    const conteos = new Map<string, ConteoCodigos>();
    if (idsCatalogo.length === 0) {
      return conteos;
    }
    const filas = await this.filas
      .createQueryBuilder('c')
      .select('c.id_catalogo', 'idCatalogo')
      .addSelect('count(*)', 'codigos')
      .addSelect('count(*) FILTER (WHERE c.precio IS NULL)', 'sinPrecio')
      .where({ idCatalogo: In([...idsCatalogo]) })
      .groupBy('c.id_catalogo')
      .getRawMany<{ idCatalogo: string; codigos: string; sinPrecio: string }>();
    for (const fila of filas) {
      conteos.set(fila.idCatalogo, {
        codigos: Number(fila.codigos),
        sinPrecio: Number(fila.sinPrecio),
      });
    }
    return conteos;
  }
}
