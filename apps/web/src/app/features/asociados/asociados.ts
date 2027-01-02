import { HttpClient } from "@angular/common/http";
import { inject, Injectable } from "@angular/core";
import { firstValueFrom } from "rxjs";

export interface Asociado {
  _id: string;
  nombre: string;
  apellidos?: string;
  funcion: "educando" | "scouter";
  estado: "prueba" | "activo" | "baja";
  seccion: string | null;
}

export interface FichaAsociado {
  _id: string;
  nombre: string;
  apellidos?: string;
  funcion: "educando" | "scouter";
  estado: "prueba" | "activo" | "baja";
  fechaAlta: string;
  historial: PeriodoSeccion[];
  usuarioId?: string | null;
  fechaNacimiento?: string | null;
  numeroAsde?: string;
  dni?: string;
  email?: string;
  telefonos?: string[];
  direccion?: string;
  codigoPostal?: string;
  municipio?: string;
  tallaCamiseta?: string;
  bonoTransporte?: boolean | null;
  observaciones?: string;
}

export interface CambiosAsociado {
  nombre: string;
  apellidos: string;
  funcion: "educando" | "scouter";
}
export interface DatosFicha extends CambiosAsociado {
  fechaNacimiento: string;
  numeroAsde: string;
  dni: string;
  email: string;
  telefonos: string[];
  direccion: string;
  codigoPostal: string;
  municipio: string;
  tallaCamiseta: string;
  bonoTransporte: boolean | null;
  observaciones: string;
}
export interface AltaAsociado extends CambiosAsociado {
  fechaAlta: string;
  seccionId: string;
}

export interface PeriodoSeccion {
  seccion: string | null;
  fechaInicio: string;
  fechaFin: string | null;
}
export interface DatosSalud {
  alergiasAlimentarias: string;
  otrasAlergias: string;
  informacionMedica: string;
  medicacion: string;
}

export interface Salud extends DatosSalud {
  updatedAt: string;
}
export interface Invitacion {
  email: string;
  token: string;
  expiraEn: string;
}
export interface Acceso {
  email: string;
  password: string;
}
@Injectable({ providedIn: "root" })
export class AsociadosService {
  private readonly http = inject(HttpClient);

  async listar() {
    const respuesta = await firstValueFrom(this.http.get<{ socios: Asociado[] }>("/api/socios"));
    return respuesta.socios;
  }

  async obtener(id: string) {
    const respuesta = await firstValueFrom(this.http.get<{ socio: FichaAsociado }>(`/api/socios/${id}`));
    return respuesta.socio;
  }

  async crear(datos: AltaAsociado) {
    const respuesta = await firstValueFrom(this.http.post<{ socio: FichaAsociado }>("/api/socios", datos));
    return respuesta.socio;
  }

  async modificar(id: string, cambios: DatosFicha) {
    const respuesta = await firstValueFrom(this.http.patch<{ socio: FichaAsociado }>(`/api/socios/${id}`, cambios));
    return respuesta.socio;
  }
  async darDeBaja(id: string, fechaBaja: string) {
    const respuesta = await firstValueFrom(
      this.http.post<{ socio: FichaAsociado }>(`/api/socios/${id}/baja`, { fechaBaja }),
    );
    return respuesta.socio;
  }
  async cambiarSeccion(id: string, datos: { seccionId: string; fecha: string }) {
    const respuesta = await firstValueFrom(
      this.http.post<{ socio: FichaAsociado }>(`/api/socios/${id}/seccion`, datos),
    );
    return respuesta.socio;
  }

  async activar(id: string) {
    const respuesta = await firstValueFrom(this.http.post<{ socio: FichaAsociado }>(`/api/socios/${id}/activar`, {}));
    return respuesta.socio;
  }

  async obtenerSalud(id: string) {
    const respuesta = await firstValueFrom(this.http.get<{ salud: Salud | null }>(`/api/socios/${id}/salud`));
    return respuesta.salud;
  }

  async guardarSalud(id: string, datos: DatosSalud) {
    const respuesta = await firstValueFrom(this.http.put<{ salud: Salud }>(`/api/socios/${id}/salud`, datos));
    return respuesta.salud;
  }

  async darAcceso(id: string, email: string) {
    const respuesta = await firstValueFrom(this.http.post<{ acceso: Acceso }>(`/api/socios/${id}/acceso`, { email }));
    return respuesta.acceso;
  }

  async invitar(id: string, email: string) {
    const respuesta = await firstValueFrom(
      this.http.post<{ invitacion: Invitacion }>(`/api/socios/${id}/invitaciones`, { email }),
    );
    return respuesta.invitacion;
  }
}
