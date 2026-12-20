import Link from "next/link";
import { CheckCircle2Icon, CloudOffIcon, GlobeIcon, LinkIcon } from "lucide-react";
import { getWebsiteSyncStatus } from "@/lib/database/website-catalog";
import { AdminCard, AdminEmpty, AdminPageHeader, adminTableStyles } from "@/components/admin/admin-ui";
import { cn } from "@/lib/utils";

// Website catalog — the tests, profiles and prices here are a copy of the
// website's, sent by "Push to support" in the website admin (nothing is
// edited here). Shows the last push, and the team's old aliases that
// couldn't be linked to a website test for certain, to add again by hand.
export default async function WebsiteCatalogPage() {
  const status = await getWebsiteSyncStatus();
  const counts = status.counts;

  return (
    <>
      <AdminPageHeader
        icon={GlobeIcon}
        title="Website catalog"
        description={
          <>
            Tests, profiles, special profiles, prices and report times come from the website. To change one, edit it in
            the website admin and press <span className="font-semibold text-foreground">Push to support</span> there.
          </>
        }
      />

      <section
        className={cn(
          "rounded-[20px] border bg-card p-5 shadow-card md:p-6",
          status.pushedAt ? "border-success/30" : "border-border"
        )}
      >
        {status.pushedAt ? (
          <div className="flex flex-col gap-5">
            <div className="flex items-start gap-4">
              <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-success/12 text-success-foreground">
                <CheckCircle2Icon className="size-5" aria-hidden />
              </span>
              <div className="min-w-0">
                <p className="text-[11px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">Last push</p>
                <p className="mt-0.5 text-[15px] font-semibold">
                  Version {status.version} · pushed {new Date(status.pushedAt).toLocaleString("en-GB")}
                </p>
              </div>
            </div>
            {counts && (
              <div className="grid gap-3 sm:grid-cols-3">
                {[
                  { label: "tests", value: counts.tests },
                  { label: "profiles", value: counts.profiles },
                  { label: "special profiles", value: counts.specials },
                ].map(({ label, value }) => (
                  <div key={label} className="rounded-xl border border-border bg-muted/40 px-4 py-3">
                    <p className="text-2xl font-bold tabular-nums">{value}</p>
                    <p className="text-[12.5px] text-muted-foreground">{label}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          <AdminEmpty icon={CloudOffIcon} title="Nothing has been pushed from the website yet." />
        )}
      </section>

      <AdminCard
        icon={LinkIcon}
        title={
          <>
            Old aliases waiting for a match{" "}
            <span className="ml-1 rounded-full bg-muted px-2 py-0.5 text-[12px] font-semibold text-muted-foreground tabular-nums">
              {status.unlinkedAliases.length}
            </span>
          </>
        }
        description={
          <>
            The team&apos;s aliases from the old catalogue are linked on every push to the website test with the same lab
            code, or else the same name. These had no certain match. Add the ones still needed on the{" "}
            <Link href="/admin/aliases" className="font-semibold text-primary underline-offset-2 hover:underline">
              Aliases
            </Link>{" "}
            page.
          </>
        }
        bodyClassName={cn("overflow-x-auto p-0 md:p-0", adminTableStyles)}
      >
        {status.unlinkedAliases.length > 0 ? (
          <table className="w-full text-sm">
            <thead className="text-left">
              <tr>
                <th>Alias</th>
                <th>Old test</th>
                <th>Old code</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/70">
              {status.unlinkedAliases.map((a) => (
                <tr key={a.id}>
                  <td className="font-medium">{a.alias}</td>
                  <td>{a.oldName}</td>
                  <td className="font-mono text-[11.5px] text-muted-foreground">{a.oldCode}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : undefined}
      </AdminCard>
    </>
  );
}
