export type FormState = {
  ok?: boolean;
  message?: string;
  fieldErrors?: Record<string, string[] | undefined>;
  data?: Record<string, string>;
};

const AUTH_ERRORS: Record<string, string> = {
  invalid_credentials: "Correo o contraseña incorrectos.",
  user_already_exists: "Ya existe una cuenta con ese correo.",
  email_exists: "Ya existe una cuenta con ese correo.",
  weak_password: "La contraseña es demasiado débil.",
  over_request_rate_limit: "Demasiados intentos. Espera un momento.",
  email_not_confirmed: "Confirma tu correo antes de entrar.",
};

export function authErrorMessage(error: { code?: string; message: string }): string {
  return (error.code && AUTH_ERRORS[error.code]) || "No pudimos completar la operación. Intenta de nuevo.";
}

/** Mensajes de excepciones de nuestras funciones SQL (ya vienen en español). */
export function dbErrorMessage(error: { code?: string; message: string }): string {
  if (error.code === "P0001" || error.code === "42501" || error.code === "28000") return error.message;
  return "Ocurrió un error inesperado. Intenta de nuevo.";
}
