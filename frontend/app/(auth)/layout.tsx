import { ThemeToggle } from "../components/theme-toggle";

export default function AuthLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-linear-to-b from-sky-100 via-cyan-50 to-white p-4 dark:from-slate-900 dark:via-slate-950 dark:to-black">
      {/* Soft cloud-like blurs */}
      <div className="pointer-events-none absolute -left-40 -top-40 h-[500px] w-[500px] rounded-full bg-sky-200/50 blur-3xl dark:bg-sky-900/20" />
      <div className="pointer-events-none absolute -bottom-32 -right-32 h-[400px] w-[400px] rounded-full bg-cyan-100/60 blur-3xl dark:bg-cyan-900/15" />
      <div className="pointer-events-none absolute left-1/2 top-1/3 h-[350px] w-[600px] -translate-x-1/2 rounded-full bg-blue-100/40 blur-3xl dark:bg-blue-900/10" />

      <div className="absolute right-4 top-4 z-20">
        <ThemeToggle />
      </div>

      <div className="relative z-10 flex w-full max-w-4xl overflow-hidden rounded-2xl bg-white/60 shadow-xl ring-1 ring-white/80 backdrop-blur-xl dark:bg-zinc-900/70 dark:ring-zinc-800/50">
        {/* Left branding panel */}
        <div className="relative hidden w-1/2 overflow-hidden bg-linear-to-br from-sky-400/20 via-cyan-300/15 to-blue-400/20 p-10 lg:flex lg:flex-col lg:justify-between">
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,rgba(56,189,248,0.12),transparent_50%),radial-gradient(ellipse_at_bottom_left,rgba(6,182,212,0.1),transparent_50%)]" />

          <div className="relative z-10">
            <h1 className="text-3xl font-bold text-slate-800 dark:text-white">
              Meet My Resume
            </h1>
            <p className="mt-2 text-base text-slate-500 dark:text-slate-300">
              Where resumes meet requirements.
            </p>
          </div>

          <ul className="relative z-10 flex flex-col gap-3">
            <li className="flex items-center gap-3 text-sm text-slate-600 dark:text-slate-200">
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-sky-500/15 text-sky-600 dark:bg-teal-500/20 dark:text-teal-400">
                <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12" /></svg>
              </span>
              ATS Optimization
            </li>
            <li className="flex items-center gap-3 text-sm text-slate-600 dark:text-slate-200">
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-sky-500/15 text-sky-600 dark:bg-teal-500/20 dark:text-teal-400">
                <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12" /></svg>
              </span>
              JD Matching
            </li>
            <li className="flex items-center gap-3 text-sm text-slate-600 dark:text-slate-200">
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-sky-500/15 text-sky-600 dark:bg-teal-500/20 dark:text-teal-400">
                <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12" /></svg>
              </span>
              AI-Powered Scoring
            </li>
          </ul>
        </div>

        {/* Right form panel */}
        <div className="flex w-full flex-col justify-center bg-white/80 p-8 backdrop-blur-sm dark:bg-zinc-900/80 sm:p-10 lg:w-1/2">
          {children}
        </div>
      </div>
    </div>
  );
}
