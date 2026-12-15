import { useMyRoles } from "@/lib/data";

/** Whether the signed-in person is an administrator. Used only to show or hide controls; the database enforces it. */
export function useAuthRole() {
  const roles = useMyRoles();
  const isAdmin = (roles.data ?? []).some((r) => r.role === "admin");
  return { isAdmin };
}
