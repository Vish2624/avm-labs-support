import { requireAdmin } from "@/lib/auth/permissions";
import { AdminSidebar } from "@/components/admin/admin-sidebar";

// Defense-in-depth alongside proxy.ts: redirects non-admins to /workspace
// server-side, so Admin pages/APIs can never be reached by URL alone
// (spec section 38: never rely on hiding the Admin nav link alone).
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await requireAdmin();
  return (
    <div className="mx-auto grid w-full max-w-7xl gap-6 px-4 py-6 md:px-8 md:py-8 lg:grid-cols-[236px_minmax(0,1fr)] lg:gap-8">
      <AdminSidebar />
      <div className="flex min-w-0 flex-col gap-6">{children}</div>
    </div>
  );
}
