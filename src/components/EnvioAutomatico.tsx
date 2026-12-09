"use client";

/**
 * Un <select> que envía su formulario apenas cambia. Sin JavaScript sigue
 * funcionando con el botón que acompaña al formulario.
 */
export function SelectQueEnvia(props: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...props} onChange={(e) => e.currentTarget.form?.requestSubmit()} />;
}
