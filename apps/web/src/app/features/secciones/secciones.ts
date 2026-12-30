import { HttpClient } from "@angular/common/http";
import { inject, Injectable } from "@angular/core";
import { firstValueFrom } from "rxjs";

export interface Seccion {
  _id: string;
  nombre: string;
}

@Injectable({ providedIn: "root" })
export class SeccionService {
  private readonly http = inject(HttpClient);

  async listar() {
    const respuesta = await firstValueFrom(this.http.get<{ secciones: Seccion[] }>("/api/secciones"));
    return respuesta.secciones;
  }
}
