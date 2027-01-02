import { HttpClient } from "@angular/common/http";
import { inject, Injectable } from "@angular/core";
import { firstValueFrom } from "rxjs";

export interface Reclamo {
  token: string;
  email: string;
  password: string;
  datosTutor: { nombre: string; apellidos: string; telefono: string };
}

@Injectable({ providedIn: "root" })
export class FamiliasService {
  private readonly http = inject(HttpClient);

  async reclamar(datos: Reclamo) {
    await firstValueFrom(this.http.post("/api/invitaciones/reclamar", datos));
  }
}
