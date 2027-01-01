import { HttpClient, HttpErrorResponse } from "@angular/common/http";
import { computed, inject, Injectable, signal } from "@angular/core";
import { firstValueFrom } from "rxjs";

export interface UsuarioSesion {
  _id: string;
  email: string;
  rol: "admin" | "responsable" | "familia" | "socio";
}

@Injectable({ providedIn: "root" })
export class SesionService {
  private readonly http = inject(HttpClient);
  readonly usuario = signal<UsuarioSesion | null>(null);
  readonly esAdmin = computed(() => this.usuario()?.rol === "admin");
  async cargar() {
    try {
      const respuesta = await firstValueFrom(this.http.get<{ usuario: UsuarioSesion }>("/api/auth/sesion"));
      this.usuario.set(respuesta.usuario);
    } catch (error) {
      if (error instanceof HttpErrorResponse && error.status === 401) {
        this.usuario.set(null);
      } else {
        throw error;
      }
    }
  }

  async entrar(email: string, password: string) {
    const respuesta = await firstValueFrom(
      this.http.post<{ usuario: UsuarioSesion }>("/api/auth/login", { email, password }),
    );
    this.usuario.set(respuesta.usuario);
  }

  async salir() {
    await firstValueFrom(this.http.post("/api/auth/logout", {}));
    this.usuario.set(null);
  }
}
