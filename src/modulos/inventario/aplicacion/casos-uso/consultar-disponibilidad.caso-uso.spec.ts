import type { MarcaPublica } from '../../../marcas/index.js';
import { Existencia } from '../../dominio/existencia.js';
import type {
  CatalogoProductos,
  DirectorioMarcasInventario,
  ProductoInventario,
} from '../puertos/directorios.puerto.js';
import type { ExistenciaRepositorio } from '../puertos/existencia.repositorio.js';
import {
  ConsultarDisponibilidadCasoUso,
  MENSAJE_IDS_INVALIDOS,
  validarIdsDisponibilidad,
} from './consultar-disponibilidad.caso-uso.js';

const ACTIVA = '00000000-0000-4000-8000-0000000000a1';
const INACTIVA = '00000000-0000-4000-8000-0000000000a2';
const DISPONIBLE = '00000000-0000-4000-8000-000000000001';
const AGOTADO = '00000000-0000-4000-8000-000000000002';
const PENDIENTE = '00000000-0000-4000-8000-000000000003';
const PENDIENTE_SIN_FECHA = '00000000-0000-4000-8000-000000000004';
const DE_MARCA_INACTIVA = '00000000-0000-4000-8000-000000000005';
const INEXISTENTE = '00000000-0000-4000-8000-000000000009';

function producto(
  id: string,
  disponibilidad: ProductoInventario['disponibilidad'],
  marcaId = ACTIVA,
): ProductoInventario {
  return { id, codigo: null, nombre: id, marcaId, disponibilidad, disponibilidadAutomatica: true };
}

function marca(id: string, activa: boolean): MarcaPublica {
  return {
    id,
    nombre: id,
    color: '#2563EB',
    colorAcento: null,
    textoSobreColor: '#FFFFFF',
    textoSobreAcento: null,
    activa,
    orden: 0,
    creadaEn: new Date('2026-11-01T00:00:00.000Z'),
  };
}

function preparar() {
  const lista = [
    producto(DISPONIBLE, 'DISPONIBLE'),
    producto(AGOTADO, 'AGOTADO'),
    producto(PENDIENTE, 'PENDIENTE_REPOSICION'),
    producto(PENDIENTE_SIN_FECHA, 'PENDIENTE_REPOSICION'),
    producto(DE_MARCA_INACTIVA, 'DISPONIBLE', INACTIVA),
  ];
  const consultados: string[][] = [];
  const productos = {
    buscarPorIds: (ids: readonly string[]) =>
      Promise.resolve(lista.filter((p) => ids.includes(p.id))),
  } as unknown as CatalogoProductos;
  const marcas: DirectorioMarcasInventario = {
    buscarPorIds: (ids) =>
      Promise.resolve([marca(ACTIVA, true), marca(INACTIVA, false)].filter((m) => ids.includes(m.id))),
  };
  const existencias = {
    buscarPorProductos: (ids: readonly string[]) => {
      consultados.push([...ids]);
      return Promise.resolve(
        [
          Existencia.reconstituir({
            idProducto: PENDIENTE,
            cantidad: 0,
            pendienteReposicion: true,
            fechaReposicion: '2026-12-20',
            actualizadoEn: new Date(),
          }),
          Existencia.reconstituir({
            idProducto: PENDIENTE_SIN_FECHA,
            cantidad: 0,
            pendienteReposicion: true,
            fechaReposicion: null,
            actualizadoEn: new Date(),
          }),
        ].filter((e) => ids.includes(e.idProducto)),
      );
    },
  } as unknown as ExistenciaRepositorio;
  return {
    caso: new ConsultarDisponibilidadCasoUso(productos, marcas, existencias),
    consultados,
  };
}

describe('D-88: ConsultarDisponibilidadCasoUso (carrito y guardados, CA-09)', () => {
  it('devuelve el estado en el orden pedido, con la fecha solo en «Pendiente de reposición»', async () => {
    const { caso } = preparar();

    const estados = await caso.ejecutar([PENDIENTE, DISPONIBLE, AGOTADO, PENDIENTE_SIN_FECHA]);

    expect(estados).toEqual([
      { id: PENDIENTE, disponibilidad: 'PENDIENTE_REPOSICION', fechaReposicion: '2026-12-20' },
      { id: DISPONIBLE, disponibilidad: 'DISPONIBLE', fechaReposicion: null },
      { id: AGOTADO, disponibilidad: 'AGOTADO', fechaReposicion: null },
      { id: PENDIENTE_SIN_FECHA, disponibilidad: 'PENDIENTE_REPOSICION', fechaReposicion: null },
    ]);
  });

  it('inexistente, eliminado o de una marca inactiva → NO_DISPONIBLE, sin decir cuál', async () => {
    const { caso } = preparar();

    const estados = await caso.ejecutar([INEXISTENTE, DE_MARCA_INACTIVA]);

    expect(estados).toEqual([
      { id: INEXISTENTE, disponibilidad: 'NO_DISPONIBLE', fechaReposicion: null },
      { id: DE_MARCA_INACTIVA, disponibilidad: 'NO_DISPONIBLE', fechaReposicion: null },
    ]);
  });

  it('nunca expone el stock ni el precio', async () => {
    const { caso } = preparar();
    const [estado] = await caso.ejecutar([PENDIENTE]);
    expect(Object.keys(estado ?? {}).toSorted()).toEqual(['disponibilidad', 'fechaReposicion', 'id']);
  });

  it('solo consulta las existencias de los pendientes de reposición', async () => {
    const { caso, consultados } = preparar();
    await caso.ejecutar([DISPONIBLE, AGOTADO]);
    expect(consultados).toEqual([]);
    await caso.ejecutar([DISPONIBLE, PENDIENTE]);
    expect(consultados).toEqual([[PENDIENTE]]);
  });
});

describe('D-88: validarIdsDisponibilidad', () => {
  it('acepta de 1 a 100 UUID, quita espacios, mayúsculas y repetidos', () => {
    expect(validarIdsDisponibilidad(` ${DISPONIBLE.toUpperCase()} ,${AGOTADO},${DISPONIBLE}`)).toEqual([
      DISPONIBLE,
      AGOTADO,
    ]);
  });

  it.each([
    ['sin el parámetro', undefined],
    ['vacío', ''],
    ['un id que no es UUID', `${DISPONIBLE},abc`],
    ['repetido como arreglo', [DISPONIBLE]],
    [
      'más de 100',
      Array.from({ length: 101 }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`).join(','),
    ],
  ])('rechaza %s con DATOS_INVALIDOS en «ids»', (_caso, entrada) => {
    expect(() => validarIdsDisponibilidad(entrada)).toThrow(MENSAJE_IDS_INVALIDOS);
  });
});
