import { LoginForm } from "./login-form";
import { BrandPanel } from "./brand-panel";
import { listActiveLocations } from "@/lib/database/locations";
import { safeNextPath } from "@/lib/auth/next-path";

const ease = "cubic-bezier(.2,.8,.2,1)";

// While true, /login shows a maintenance screen instead of the sign-in form,
// so nobody new can sign in. Flip back to false to restore the login page.
const MAINTENANCE_MODE = false;

function MaintenanceNotice() {
  return (
    <main className="flex min-h-svh flex-col items-center justify-center gap-3 bg-background p-6 text-center">
      <p className="font-mono text-sm text-muted-foreground">503</p>
      <h1 className="text-xl font-semibold">Server under maintenance</h1>
      <p className="max-w-sm text-sm text-muted-foreground">
        AVM Support is temporarily unavailable while we carry out scheduled maintenance. Please check back later.
      </p>
    </main>
  );
}

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string | string[] }> }) {
  if (MAINTENANCE_MODE) return <MaintenanceNotice />;

  // The page the agent was on before being asked to sign in (proxy.ts).
  const { next } = await searchParams;
  const returnTo = safeNextPath(typeof next === "string" ? next : null) ?? "/workspace";

  // The brand panel's location chips are the real pricing locations; the
  // page still renders (without chips) if they can't be loaded.
  const locations = await listActiveLocations().catch(() => []);

  return (
    <main className="grid min-h-svh grid-cols-1 bg-background lg:grid-cols-[1.1fr_1fr]">
      <BrandPanel locations={locations.map(({ name, currencyCode }) => ({ name, currencyCode }))} />

      <section className="relative flex min-w-0 flex-col items-center overflow-hidden px-4 pt-10 pb-6 sm:px-6 lg:pt-12">
        <div
          aria-hidden
          className="pointer-events-none absolute -top-40 left-1/2 size-[520px] -translate-x-1/2 rounded-full bg-primary/8 blur-[110px]"
        />

        <div className="relative my-auto flex w-full max-w-[440px] flex-col gap-6">
          <div
            className="flex flex-col gap-7 rounded-[24px] border border-border bg-card p-7 shadow-card sm:p-9"
            style={{ animation: `avm-fade-up .6s .05s ${ease} both` }}
          >
            <div className="flex flex-col gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element -- static local SVG, no benefit from next/image */}
              <img
                src="/logo/avm-labs-logo-full.svg"
                alt="AVM Labs"
                className="mb-3 h-16 w-auto self-start lg:hidden dark:rounded-xl dark:bg-white dark:px-3 dark:py-1.5"
                style={{ animation: `avm-fade-up .6s .05s ${ease} both` }}
              />
              <span
                className="inline-flex items-center gap-1.5 self-start rounded-full bg-primary/8 px-2.5 py-1 text-[11px] font-semibold tracking-[0.08em] text-primary uppercase"
                style={{ animation: `avm-fade-up .6s .1s ${ease} both` }}
              >
                <span className="size-1.5 rounded-full bg-primary" aria-hidden />
                Support team
              </span>
              <h1 className="m-0 flex flex-wrap gap-x-2 gap-y-1 text-[30px] leading-tight font-bold tracking-[-0.025em]">
                {["Sign", "in", "to"].map((word, index) => (
                  <span key={word} className="inline-block" style={{ animation: `avm-word-in .7s ${0.14 + index * 0.06}s ${ease} both` }}>
                    {word}
                  </span>
                ))}
                <span className="inline-block text-primary" style={{ animation: `avm-word-in .7s .32s ${ease} both` }}>
                  AVM Support
                </span>
              </h1>
              <p
                className="m-0 text-sm text-muted-foreground"
                style={{ animation: `avm-fade-up .6s .38s ${ease} both` }}
              >
                Enter your username and password to continue.
              </p>
            </div>

            <LoginForm returnTo={returnTo} />
          </div>

          <p
            className="m-0 text-center text-[13px] text-muted-foreground"
            style={{ animation: `avm-fade-up .6s .34s ${ease} both` }}
          >
            Trouble signing in? Ask an admin to reset your access.
          </p>
        </div>

        <p className="relative m-0 pt-10 text-center text-xs text-muted-foreground/80">
          © {new Date().getFullYear()} AVM Labs · Internal use only
        </p>
      </section>
    </main>
  );
}
