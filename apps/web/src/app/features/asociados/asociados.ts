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

@Injectable({ providedIn: "root" })
export class AsociadosService {
  private readonly http = inject(HttpClient);

  async listar() {
    const respuesta = await firstValueFrom(this.http.get<{ socios: Asociado[] }>("/api/socios"));
    return respuesta.socios;
  }
}
