"use client";

import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRightIcon, CheckIcon, CircleAlertIcon, LockIcon, UserIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { signInAction, type LoginState } from "./actions";

const initialState: LoginState = { error: null };

const inputClassName =
  "peer h-12 w-full rounded-xl border border-input bg-card pl-11 text-[14.5px] shadow-card outline-none transition-[border-color,box-shadow] duration-200 placeholder:text-muted-foreground/60 hover:border-muted-foreground/50 focus:border-primary focus:ring-4 focus:ring-primary/12";

const labelClassName = "flex flex-col gap-2 text-[13px] font-semibold text-foreground";

const iconClassName =
  "pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-muted-foreground transition-colors peer-focus:text-primary";

export function LoginForm({ returnTo = "/workspace" }: { returnTo?: string }) {
  const [state, formAction, pending] = useActionState(signInAction, initialState);
  const [showPassword, setShowPassword] = useState(false);
  const router = useRouter();

  // Signed in: let the "✓ Welcome back" tick land, then go back to the
  // page the agent was on (or the workspace).
  useEffect(() => {
    if (!state.success) return;
    const timeout = setTimeout(() => {
      router.replace(returnTo);
      router.refresh();
    }, 550);
    return () => clearTimeout(timeout);
  }, [state.success, router, returnTo]);

  return (
    <form
      action={formAction}
      // Re-keyed on each new error so the shake replays for a repeat mistake.
      key={state.error ? `error-${state.attempt ?? 0}` : "form"}
      className="flex flex-col gap-5"
      style={{
        animation: state.error ? "avm-shake .4s ease" : "avm-fade-up .6s .28s cubic-bezier(.2,.8,.2,1) both",
      }}
    >
      <label className={labelClassName}>
        User Name
        <div className="relative">
          <input
            name="username"
            type="text"
            required
            autoFocus
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            placeholder="User Name"
            className={cn(inputClassName, "pr-3.5")}
          />
          <UserIcon className={iconClassName} />
        </div>
      </label>
      <label className={labelClassName}>
        Password
        <div className="relative">
          <input
            name="password"
            type={showPassword ? "text" : "password"}
            required
            autoComplete="current-password"
            placeholder="••••••••"
            className={cn(inputClassName, "pr-16")}
          />
          <LockIcon className={iconClassName} />
          <button
            type="button"
            onClick={() => setShowPassword((prev) => !prev)}
            aria-label={showPassword ? "Hide password" : "Show password"}
            className="absolute top-1/2 right-2 h-8 -translate-y-1/2 rounded-lg px-2.5 text-[12.5px] font-semibold text-muted-foreground transition-colors hover:bg-muted hover:text-primary"
          >
            {showPassword ? "Hide" : "Show"}
          </button>
        </div>
      </label>

      {state.error ? (
        <p className="m-0 flex items-start gap-2.5 rounded-xl border border-destructive/20 bg-destructive/8 px-3.5 py-3 text-[13px] leading-snug font-medium text-destructive avm-fade-up">
          <CircleAlertIcon className="mt-px size-4 shrink-0" aria-hidden />
          <span>{state.error}</span>
        </p>
      ) : null}

      <button
        type="submit"
        disabled={pending || state.success}
        className="group relative mt-1 flex h-12 w-full items-center justify-center gap-2.5 overflow-hidden rounded-xl bg-primary text-[15px] font-semibold text-primary-foreground shadow-[0_10px_24px_-12px_var(--primary)] transition-[transform,translate,scale,rotate,box-shadow,filter] duration-200 hover:-translate-y-px hover:shadow-[0_16px_32px_-12px_var(--primary)] hover:brightness-105 focus-visible:ring-4 focus-visible:ring-primary/25 focus-visible:outline-none active:scale-[0.98] disabled:cursor-wait disabled:opacity-90"
      >
        {pending ? (
          <span className="size-[15px] animate-spin rounded-full border-2 border-white/35 border-t-white" />
        ) : null}
        {state.success && !pending ? <CheckIcon className="relative size-4 avm-check" /> : null}
        <span className="relative">{pending ? "Signing in…" : state.success ? "Welcome back" : "Sign in"}</span>
        {!pending && !state.success ? (
          <ArrowRightIcon className="relative size-4 transition-transform duration-200 group-hover:translate-x-0.5" aria-hidden />
        ) : null}
      </button>
    </form>
  );
}
