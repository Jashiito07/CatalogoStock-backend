import type { Reloj } from '../../../../compartido/aplicacion/reloj.puerto.js';
import type { UnidadDeTrabajo } from '../../../../compartido/aplicacion/unidad-trabajo.puerto.js';
import type { ServicioAuditoria } from '../../../auditoria/index.js';
import {
  COSTO_DELIVERY_INICIAL,
  type EntradaPerfilVendedor,
  PAIS_TIENDA,
  PerfilVendedor,
  type ProvinciaEcuador,
  TiendaNoConfiguradaError,
} from '../../dominio/perfil-vendedor.js';
import type { PerfilVendedorRepositorio } from '../puertos/perfil-vendedor.repositorio.js';
import type { UsuarioRepositorio } from '../puertos/usuario.repositorio.js';

/** Perfil del Vendedor para la API; con todos los campos `null` si aún no existe (RF-USU-08). */
export interface VistaPerfilVendedor {
  nombreComercial: string | null;
  ciudad: string | null;
  provincia: ProvinciaEcuador | null;
  whatsapp: string | null;
  /** D-195: siempre tiene un valor (US$ 1.50 al empezar). */
  costoDelivery: string;
}

export interface VistaTienda {
  nombreComercial: string;
  ciudad: string;
  provincia: ProvinciaEcuador;
  pais: typeof PAIS_TIENDA;
  whatsapp: string;
  /** D-195. */
  costoDelivery: string;
}

/** `GET /vendedor/perfil`: el perfil del Vendedor del token o todos los campos `null`. */
export class ObtenerPerfilVendedorCasoUso {
  constructor(private readonly perfiles: PerfilVendedorRepositorio) {}

  async ejecutar(idVendedor: string): Promise<VistaPerfilVendedor> {
    const perfil = await this.perfiles.obtener(idVendedor);
    return {
      nombreComercial: perfil?.nombreComercial ?? null,
      ciudad: perfil?.ciudad ?? null,
      provincia: perfil?.provincia ?? null,
      whatsapp: perfil?.whatsapp ?? null,
      costoDelivery: perfil?.costoDelivery ?? COSTO_DELIVERY_INICIAL,
    };
  }
}

/**
 * `PUT /vendedor/perfil`: crea o reemplaza el perfil del Vendedor del token (los
 * cuatro campos de texto son obligatorios; 400 por campo; sin costo de delivery se conserva el que había). `PERFIL_VENDEDOR_ACTUALIZADO`
 * con solo los **nombres** de los campos que cambian, en la misma transacción.
 */
export class GuardarPerfilVendedorCasoUso {
  constructor(
    private readonly perfiles: PerfilVendedorRepositorio,
    private readonly reloj: Reloj,
    private readonly unidadTrabajo: UnidadDeTrabajo,
    private readonly auditoria: ServicioAuditoria,
  ) {}

  async ejecutar(
    idVendedor: string,
    entrada: EntradaPerfilVendedor,
  ): Promise<VistaPerfilVendedor> {
    const perfil = await this.unidadTrabajo.ejecutar(async () => {
      const anterior = await this.perfiles.obtener(idVendedor);
      const nuevo = PerfilVendedor.crear(
        idVendedor,
        { ...entrada, costoDelivery: entrada.costoDelivery ?? anterior?.costoDelivery },
        this.reloj.ahora(),
      );
      await this.perfiles.guardar(nuevo);
      await this.auditoria.registrar({
        accion: 'PERFIL_VENDEDOR_ACTUALIZADO',
        idUsuario: idVendedor,
        entidad: 'USUARIO',
        idEntidad: idVendedor,
        detalle: { campos: nuevo.camposCambiados(anterior) },
      });
      return nuevo;
    });
    return {
      nombreComercial: perfil.nombreComercial,
      ciudad: perfil.ciudad,
      provincia: perfil.provincia,
      whatsapp: perfil.whatsapp,
      costoDelivery: perfil.costoDelivery,
    };
  }
}

/**
 * `GET /tienda` (usuarios con sesión): el perfil del **único** Vendedor. 404
 * `TIENDA_NO_CONFIGURADA` si aún no lo completó.
 */
export class ConsultarTiendaCasoUso {
  constructor(
    private readonly usuarios: UsuarioRepositorio,
    private readonly perfiles: PerfilVendedorRepositorio,
  ) {}

  async ejecutar(): Promise<VistaTienda> {
    const vendedor = await this.usuarios.buscarVendedor();
    const perfil =
      vendedor === null ? null : await this.perfiles.obtener(vendedor.id);
    if (perfil === null) {
      throw new TiendaNoConfiguradaError();
    }
    return {
      nombreComercial: perfil.nombreComercial,
      ciudad: perfil.ciudad,
      provincia: perfil.provincia,
      pais: PAIS_TIENDA,
      whatsapp: perfil.whatsapp,
      costoDelivery: perfil.costoDelivery,
    };
  }
}
