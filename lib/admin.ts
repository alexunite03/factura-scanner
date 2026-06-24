// Rol de gestor (contable de la gestoría), SERVER-ONLY.
//
// Con el login mock de la demo, el rol se decide por lista de emails en la
// variable de entorno ADMIN_EMAILS (.env.local, separados por comas). El
// gestor ve las facturas de todos los clientes y verifica las que no son
// VERI*FACTU. En producción esto debe sustituirse por autenticación real.

export function isAdmin(email: string | null | undefined): boolean {
  if (!email) return false;
  return (process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean)
    .includes(email.trim().toLowerCase());
}
