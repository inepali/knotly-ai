// src/app/admin/layout.tsx — every admin page sits in the admin sidebar shell.
import AdminShell from "@/components/dashboard/AdminShell";

export const metadata = { title: "Knotly admin" };

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <AdminShell>{children}</AdminShell>;
}
