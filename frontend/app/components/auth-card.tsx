"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import anime from "animejs/lib/anime.es.js";

type AuthView = "login" | "signup" | "forgot-password";

function viewFromPath(pathname: string): AuthView {
  if (pathname === "/signup") return "signup";
  if (pathname === "/forgot-password") return "forgot-password";
  return "login";
}

function pathFromView(view: AuthView): string {
  if (view === "signup") return "/signup";
  if (view === "forgot-password") return "/forgot-password";
  return "/login";
}

export function AuthCard() {
  const pathname = usePathname();
  const [view, setView] = useState<AuthView>(() => viewFromPath(pathname));
  const wrapperRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const animating = useRef(false);

  const flipTo = useCallback((nextView: AuthView) => {
    if (nextView === view || animating.current) return;

    const wrapper = wrapperRef.current;
    const card = cardRef.current;
    if (!wrapper || !card) {
      setView(nextView);
      return;
    }

    animating.current = true;
    const oldHeight = wrapper.offsetHeight;
    wrapper.style.height = `${oldHeight}px`;

    anime({
      targets: card,
      scaleX: [1, 0],
      scaleY: [1, 0.95],
      opacity: [1, 0],
      duration: 350,
      easing: "easeInQuart",
      complete() {
        setView(nextView);

        requestAnimationFrame(() => {
          wrapper.style.height = "auto";
          const newHeight = wrapper.offsetHeight;
          wrapper.style.height = `${oldHeight}px`;

          anime({
            targets: wrapper,
            height: [oldHeight, newHeight],
            duration: 450,
            easing: "easeInOutQuart",
            complete() {
              wrapper.style.height = "auto";
            },
          });

          anime({
            targets: card,
            scaleX: [0, 1],
            scaleY: [0.95, 1],
            opacity: [0, 1],
            duration: 450,
            easing: "easeOutQuart",
            complete() {
              animating.current = false;
            },
          });
        });
      },
    });
  }, [view]);

  const navigateTo = useCallback(
    (path: string) => {
      const nextView = viewFromPath(path);
      if (nextView === view) return;
      window.history.pushState(null, "", path);
      flipTo(nextView);
    },
    [view, flipTo],
  );

  useEffect(() => {
    const onPopState = () => flipTo(viewFromPath(window.location.pathname));
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [flipTo]);

  return (
    <div ref={wrapperRef} style={{ overflow: "hidden" }}>
      <div
        ref={cardRef}
        style={{ transformOrigin: "center center", willChange: "transform, opacity" }}
      >
        {view === "login" && <LoginForm onNavigate={navigateTo} />}
        {view === "signup" && <SignupForm onNavigate={navigateTo} />}
        {view === "forgot-password" && (
          <ForgotPasswordForm onNavigate={navigateTo} />
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Form components                                                    */
/* ------------------------------------------------------------------ */

function LoginForm({ onNavigate }: { onNavigate: (path: string) => void }) {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h2 className="text-2xl font-bold text-zinc-900 dark:text-zinc-50">
          Welcome Back
        </h2>
        <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
          Login to your account
        </p>
      </div>

      <form className="flex flex-col gap-5">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="email" className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
            Email
          </label>
          <div className="flex items-center gap-2 rounded-lg border border-zinc-300 bg-zinc-50 px-3 py-2.5 focus-within:border-blue-500 focus-within:ring-1 focus-within:ring-blue-500 dark:border-zinc-700 dark:bg-zinc-800">
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 text-zinc-400"><rect width="20" height="16" x="2" y="4" rx="2" /><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" /></svg>
            <input
              id="email"
              name="email"
              type="email"
              placeholder="you@example.com"
              className="w-full bg-transparent text-sm text-zinc-900 outline-none placeholder:text-zinc-400 dark:text-zinc-50"
            />
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="password" className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
            Password
          </label>
          <div className="flex items-center gap-2 rounded-lg border border-zinc-300 bg-zinc-50 px-3 py-2.5 focus-within:border-blue-500 focus-within:ring-1 focus-within:ring-blue-500 dark:border-zinc-700 dark:bg-zinc-800">
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 text-zinc-400"><rect width="18" height="11" x="3" y="11" rx="2" ry="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" /></svg>
            <input
              id="password"
              name="password"
              type="password"
              placeholder="••••••••"
              className="w-full bg-transparent text-sm text-zinc-900 outline-none placeholder:text-zinc-400 dark:text-zinc-50"
            />
          </div>
        </div>

        <button
          type="submit"
          className="rounded-lg bg-linear-to-r from-blue-600 to-blue-500 px-4 py-2.5 text-sm font-semibold text-white shadow-md transition-all hover:from-blue-700 hover:to-blue-600 hover:shadow-lg"
        >
          Login
        </button>
      </form>

      <div className="flex flex-col items-center gap-2 text-sm">
        <button
          onClick={() => onNavigate("/forgot-password")}
          className="text-zinc-500 hover:text-zinc-700 dark:text-zinc-400 dark:hover:text-zinc-200"
        >
          Forgot password?
        </button>
        <p className="text-zinc-500 dark:text-zinc-400">
          Don&apos;t have an account?{" "}
          <button
            onClick={() => onNavigate("/signup")}
            className="font-semibold text-blue-600 hover:underline dark:text-blue-400"
          >
            Sign Up
          </button>
        </p>
      </div>
    </div>
  );
}

function SignupForm({ onNavigate }: { onNavigate: (path: string) => void }) {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h2 className="text-2xl font-bold text-zinc-900 dark:text-zinc-50">
          Create Account
        </h2>
        <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
          Get started with Meet My Resume
        </p>
      </div>

      <form className="flex flex-col gap-5">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="name" className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
            Full Name
          </label>
          <div className="flex items-center gap-2 rounded-lg border border-zinc-300 bg-zinc-50 px-3 py-2.5 focus-within:border-blue-500 focus-within:ring-1 focus-within:ring-blue-500 dark:border-zinc-700 dark:bg-zinc-800">
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 text-zinc-400"><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" /><circle cx="12" cy="7" r="4" /></svg>
            <input
              id="name"
              name="name"
              type="text"
              placeholder="Jane Doe"
              className="w-full bg-transparent text-sm text-zinc-900 outline-none placeholder:text-zinc-400 dark:text-zinc-50"
            />
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="signup-email" className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
            Email
          </label>
          <div className="flex items-center gap-2 rounded-lg border border-zinc-300 bg-zinc-50 px-3 py-2.5 focus-within:border-blue-500 focus-within:ring-1 focus-within:ring-blue-500 dark:border-zinc-700 dark:bg-zinc-800">
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 text-zinc-400"><rect width="20" height="16" x="2" y="4" rx="2" /><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" /></svg>
            <input
              id="signup-email"
              name="email"
              type="email"
              placeholder="you@example.com"
              className="w-full bg-transparent text-sm text-zinc-900 outline-none placeholder:text-zinc-400 dark:text-zinc-50"
            />
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="signup-password" className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
            Password
          </label>
          <div className="flex items-center gap-2 rounded-lg border border-zinc-300 bg-zinc-50 px-3 py-2.5 focus-within:border-blue-500 focus-within:ring-1 focus-within:ring-blue-500 dark:border-zinc-700 dark:bg-zinc-800">
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 text-zinc-400"><rect width="18" height="11" x="3" y="11" rx="2" ry="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" /></svg>
            <input
              id="signup-password"
              name="password"
              type="password"
              placeholder="••••••••"
              className="w-full bg-transparent text-sm text-zinc-900 outline-none placeholder:text-zinc-400 dark:text-zinc-50"
            />
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="confirm-password" className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
            Confirm Password
          </label>
          <div className="flex items-center gap-2 rounded-lg border border-zinc-300 bg-zinc-50 px-3 py-2.5 focus-within:border-blue-500 focus-within:ring-1 focus-within:ring-blue-500 dark:border-zinc-700 dark:bg-zinc-800">
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 text-zinc-400"><rect width="18" height="11" x="3" y="11" rx="2" ry="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" /></svg>
            <input
              id="confirm-password"
              name="confirm-password"
              type="password"
              placeholder="••••••••"
              className="w-full bg-transparent text-sm text-zinc-900 outline-none placeholder:text-zinc-400 dark:text-zinc-50"
            />
          </div>
        </div>

        <button
          type="submit"
          className="rounded-lg bg-linear-to-r from-blue-600 to-blue-500 px-4 py-2.5 text-sm font-semibold text-white shadow-md transition-all hover:from-blue-700 hover:to-blue-600 hover:shadow-lg"
        >
          Create Account
        </button>
      </form>

      <p className="text-center text-sm text-zinc-500 dark:text-zinc-400">
        Already have an account?{" "}
        <button
          onClick={() => onNavigate("/login")}
          className="font-semibold text-blue-600 hover:underline dark:text-blue-400"
        >
          Sign In
        </button>
      </p>
    </div>
  );
}

function ForgotPasswordForm({
  onNavigate,
}: {
  onNavigate: (path: string) => void;
}) {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h2 className="text-2xl font-bold text-zinc-900 dark:text-zinc-50">
          Reset Password
        </h2>
        <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
          Enter your email and we&apos;ll send you a reset link
        </p>
      </div>

      <form className="flex flex-col gap-5">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="reset-email" className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
            Email
          </label>
          <div className="flex items-center gap-2 rounded-lg border border-zinc-300 bg-zinc-50 px-3 py-2.5 focus-within:border-blue-500 focus-within:ring-1 focus-within:ring-blue-500 dark:border-zinc-700 dark:bg-zinc-800">
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 text-zinc-400"><rect width="20" height="16" x="2" y="4" rx="2" /><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" /></svg>
            <input
              id="reset-email"
              name="email"
              type="email"
              placeholder="you@example.com"
              className="w-full bg-transparent text-sm text-zinc-900 outline-none placeholder:text-zinc-400 dark:text-zinc-50"
            />
          </div>
        </div>

        <button
          type="submit"
          className="rounded-lg bg-linear-to-r from-blue-600 to-blue-500 px-4 py-2.5 text-sm font-semibold text-white shadow-md transition-all hover:from-blue-700 hover:to-blue-600 hover:shadow-lg"
        >
          Send Reset Link
        </button>
      </form>

      <p className="text-center text-sm text-zinc-500 dark:text-zinc-400">
        Remember your password?{" "}
        <button
          onClick={() => onNavigate("/login")}
          className="font-semibold text-blue-600 hover:underline dark:text-blue-400"
        >
          Back to Sign In
        </button>
      </p>
    </div>
  );
}
