// Solo para tests. En producción permanece undefined.
let hookAntesDeBorrar: (() => Promise<void>) | undefined;

export function establecerHookAntesDeBorrar(fn: (() => Promise<void>) | undefined): void {
  hookAntesDeBorrar = fn;
}

export function obtenerHookAntesDeBorrar(): (() => Promise<void>) | undefined {
  return hookAntesDeBorrar;
}
