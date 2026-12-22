import { Logger } from '@nestjs/common';
import type { OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';
import { MAXIMO_AJUSTES_REPLICA } from '../../aplicacion/casos-uso/recibir-replica.caso-uso.js';
import type { CatalogoRepositorio } from '../../aplicacion/puertos/catalogo.repositorio.js';
import type { CodigoCatalogoRepositorio } from '../../aplicacion/puertos/codigo-catalogo.repositorio.js';
import type { FotosCodigos } from '../../aplicacion/puertos/fotos-codigos.puerto.js';
import type { EstadoReplica, ReplicaCatalogos } from '../../aplicacion/puertos/replica-catalogos.puerto.js';
import type { AjusteReplica, CodigoCatalogo } from '../../dominio/codigo-catalogo.js';

export const CABECERA_REPLICA = 'x-clave-replica';
const ESPERA_AL_ARRANCAR_MS = 15_000;
const ESPERA_REINTENTO_MS = 30_000;
const TIEMPO_MAXIMO_MS = 30_000;

/** Lo que ve el Vendedor cuando producción no acepta el envío. */
const PROBLEMAS: Readonly<Record<number, string>> = {
  401: 'La clave no coincide con la de producción.',
  404: 'En producción no está vigente este mismo PDF.',
  409: 'Producción está leyendo el catálogo; se enviará solo al terminar.',
  503: 'Producción todavía no tiene la clave configurada.',
};
const SIN_RESPUESTA = 'No hay conexión con producción; se reintenta solo.';

/** Ajustado por el Vendedor o con un color, que también se puede corregir a mano. */
const conAjustes = (a: AjusteReplica): boolean =>
  a.boton !== undefined || a.datos !== undefined || a.otras.length > 0 || a.color !== null || a.foto !== undefined;

/**
 * D-174: envía a producción lo que el Vendedor ajusta en Pruebas. Cola en memoria: al arrancar se
 * mandan todos los ajustes otra vez (repetirlos no cambia nada), así que un apagón no pierde ninguno.
 * El log no incluye la clave ni la respuesta.
 */
export class ReplicaCatalogosHttp implements ReplicaCatalogos, OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger('ReplicaRevista');
  /** Códigos por catálogo; `TODOS` manda cada código con ajustes. */
  private readonly cola = new Map<string, Set<string> | 'TODOS'>();
  private temporizador: NodeJS.Timeout | undefined;
  private enCurso: Promise<void> | null = null;
  private cerrado = false;
  private ultimoEnvio: Date | null = null;
  private problema: string | null = null;

  constructor(
    private readonly destino: string,
    private readonly clave: string,
    private readonly catalogos: CatalogoRepositorio,
    private readonly codigos: CodigoCatalogoRepositorio,
    private readonly pedir: typeof fetch = fetch,
    private readonly fotos?: Pick<FotosCodigos, 'leer'>,
  ) {}

  onApplicationBootstrap(): void {
    this.esperar(ESPERA_AL_ARRANCAR_MS, true);
  }

  onApplicationShutdown(): void {
    this.cerrado = true;
    clearTimeout(this.temporizador);
  }

  programar(idCatalogo: string, idsCodigos: readonly string[]): void {
    const enCola = this.cola.get(idCatalogo);
    if (enCola !== 'TODOS') this.cola.set(idCatalogo, new Set([...(enCola ?? []), ...idsCodigos]));
    void this.enviarPendientes();
  }

  estado(): EstadoReplica {
    let pendientes = 0;
    for (const ids of this.cola.values()) pendientes += ids === 'TODOS' ? 1 : ids.size;
    return { activa: true, pendientes, ultimoEnvio: this.ultimoEnvio, problema: pendientes === 0 ? null : this.problema };
  }

  private esperar(ms: number, todos = false): void {
    clearTimeout(this.temporizador);
    if (this.cerrado) return;
    this.temporizador = setTimeout(() => void (todos ? this.enviarTodo() : this.enviarPendientes()), ms);
    this.temporizador.unref();
  }

  /** Pone en cola todos los ajustes de los catálogos vigentes. Público para las pruebas. */
  async enviarTodo(): Promise<void> {
    try {
      for (const catalogo of await this.catalogos.listarVigentes()) this.cola.set(catalogo.id, 'TODOS');
    } catch {
      this.esperar(ESPERA_REINTENTO_MS, true);
      return;
    }
    await this.enviarPendientes();
  }

  /** Vacía la cola; un envío a la vez. Público para las pruebas. */
  async enviarPendientes(): Promise<void> {
    while (this.enCurso !== null) await this.enCurso;
    if (this.cerrado || this.cola.size === 0) return;
    this.enCurso = this.vaciar().finally(() => {
      this.enCurso = null;
    });
    await this.enCurso;
  }

  private async vaciar(): Promise<void> {
    const tanda = new Map(this.cola);
    this.cola.clear();
    for (const [idCatalogo, ids] of tanda) {
      let problema: string | null;
      try {
        problema = await this.enviar(idCatalogo, ids);
      } catch {
        problema = SIN_RESPUESTA;
      }
      if (problema === null) {
        this.ultimoEnvio = new Date();
        continue;
      }
      if (problema !== this.problema) this.logger.warn(`Ajustes de la revista sin enviar: ${problema}`);
      this.problema = problema;
      // Vuelve a la cola junto con lo que se haya ajustado mientras tanto.
      const nuevos = this.cola.get(idCatalogo);
      this.cola.set(idCatalogo, ids === 'TODOS' || nuevos === 'TODOS' ? 'TODOS' : new Set([...ids, ...(nuevos ?? [])]));
    }
    if (this.cola.size > 0) this.esperar(ESPERA_REINTENTO_MS);
    else this.problema = null;
  }

  /** `null` si llegó todo; si no, el motivo. */
  private async enviar(idCatalogo: string, ids: Set<string> | 'TODOS'): Promise<string | null> {
    const catalogo = await this.catalogos.buscarPorId(idCatalogo);
    if (catalogo === null || !catalogo.vigente) return null;
    if (catalogo.estadoLectura !== 'LISTA' || catalogo.estadoPaginas !== 'LISTA') {
      return 'El catálogo se está leyendo en Pruebas; se enviará al terminar.';
    }
    // Se manda el estado guardado ahora, no el de cuando se puso en cola.
    const codigos: CodigoCatalogo[] = await this.codigos.listar(idCatalogo);
    const ajustes = codigos
      .filter((c) => ids === 'TODOS' || ids.has(c.id))
      .map((c) => c.aReplica())
      .filter((a) => ids !== 'TODOS' || conAjustes(a));
    let cambiados = 0;
    for (let i = 0; i < ajustes.length; i += MAXIMO_AJUSTES_REPLICA) {
      const respuesta = await this.pedir(`${this.destino}/catalogos/replica`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', [CABECERA_REPLICA]: this.clave },
        body: JSON.stringify({
          tamanioBytes: catalogo.tamanioBytes,
          ajustes: ajustes.slice(i, i + MAXIMO_AJUSTES_REPLICA),
        }),
        redirect: 'error',
        signal: AbortSignal.timeout(TIEMPO_MAXIMO_MS),
      });
      if (respuesta.status === 404 && ids === 'TODOS') {
        // Al arrancar se intentan todos los catálogos: uno que solo está en Pruebas no es un problema.
        this.logger.log(`El catálogo «${catalogo.nombre}» no está en producción: no se envía.`);
        return null;
      }
      if (!respuesta.ok) return PROBLEMAS[respuesta.status] ?? `Producción respondió con el error ${respuesta.status}.`;
      const resultado = (await respuesta.json()) as { cambiados: number; sinFoto?: string[] };
      cambiados += resultado.cambiados;
      // D-187: una versión anterior de producción no pide fotos.
      const problema = await this.enviarFotos(catalogo.tamanioBytes, ajustes, resultado.sinFoto ?? []);
      if (problema !== null) return problema;
    }
    this.logger.log(`Ajustes de la revista enviados: ${ajustes.length} códigos, ${cambiados} cambiados.`);
    return null;
  }

  /** D-187: manda una vez cada foto que falta, con todos los códigos que la usan. */
  private async enviarFotos(
    tamanioBytes: number,
    ajustes: readonly AjusteReplica[],
    faltan: readonly string[],
  ): Promise<string | null> {
    const porFoto = new Map<string, string[]>();
    for (const { codigo, foto } of ajustes) {
      if (foto !== undefined && faltan.includes(codigo)) porFoto.set(foto, [...(porFoto.get(foto) ?? []), codigo]);
    }
    for (const [foto, codigos] of porFoto) {
      const contenido = (await this.fotos?.leer(foto)) ?? null;
      if (contenido === null) {
        this.logger.warn('Falta el archivo de una foto de la revista: no se envía.');
        continue;
      }
      const cuerpo = new FormData();
      cuerpo.set('tamanioBytes', String(tamanioBytes));
      cuerpo.set('foto', foto);
      cuerpo.set('codigos', codigos.join(','));
      cuerpo.set('archivo', new Blob([new Uint8Array(contenido)], { type: 'image/webp' }), `${foto}.webp`);
      const respuesta = await this.pedir(`${this.destino}/catalogos/replica/foto`, {
        method: 'POST',
        headers: { [CABECERA_REPLICA]: this.clave },
        body: cuerpo,
        redirect: 'error',
        signal: AbortSignal.timeout(TIEMPO_MAXIMO_MS),
      });
      if (!respuesta.ok) return PROBLEMAS[respuesta.status] ?? `Producción no aceptó una foto (error ${respuesta.status}).`;
    }
    return null;
  }
}
