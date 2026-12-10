/**
 * Qué puede hacer cada cuenta. Funciones puras, sin base ni cookies: las usan
 * las acciones de servidor para decidir y las pantallas para mostrar solo lo
 * que corresponde. El control que vale es el de las acciones; esconder un
 * botón es solo comodidad.
 */

export type Rol = "total" | "academico" | "area";

export type Usuario = {
  id: number;
  email: string;
  nombre: string;
  rol: Rol;
  /** Las carreras o áreas a cargo. Solo cuentan para el rol «area». */
  areas: number[];
  /** Tiene una contraseña provisoria: no puede guardar nada hasta cambiarla. */
  debeCambiar: boolean;
};

export const ROLES: { valor: Rol; nombre: string; descripcion: string }[] = [
  {
    valor: "total",
    nombre: "Administración total",
    descripcion: "Todo, incluidas las cuentas de usuario.",
  },
  {
    valor: "academico",
    nombre: "Secretaría académica",
    descripcion: "Aulas, feriados y las clases y materias de cualquier carrera. No las cuentas.",
  },
  {
    valor: "area",
    nombre: "Carrera o área",
    descripcion: "Las clases y materias de las carreras o áreas a cargo, en cualquier aula libre.",
  },
];

export function nombreDeRol(rol: Rol): string {
  return ROLES.find((r) => r.valor === rol)?.nombre ?? rol;
}

/** Cuentas de usuario y la lista de carreras y áreas (de ahí salen los permisos). */
export function puedeCuentas(u: Usuario | null): boolean {
  return u?.rol === "total";
}

export function puedeAulasYFeriados(u: Usuario | null): boolean {
  return u?.rol === "total" || u?.rol === "academico";
}

export function puedeVerRegistro(u: Usuario | null): boolean {
  return u?.rol === "total" || u?.rol === "academico";
}

/** Clases y materias de cualquier carrera o área. */
export function puedeTodasLasAreas(u: Usuario | null): boolean {
  return u?.rol === "total" || u?.rol === "academico";
}

/** Clases y materias de esa carrera o área. */
export function puedeArea(u: Usuario | null, areaId: number): boolean {
  if (!u) return false;
  return puedeTodasLasAreas(u) || u.areas.includes(areaId);
}

/** Si tiene alguna carrera o área donde cargar clases. */
export function puedeCargarClases(u: Usuario | null): boolean {
  return !!u && (puedeTodasLasAreas(u) || u.areas.length > 0);
}

/** Se queda solo con lo que la cuenta puede tocar. */
export function areasPermitidas<T extends { id: number }>(u: Usuario | null, areas: T[]): T[] {
  return areas.filter((a) => puedeArea(u, a.id));
}
