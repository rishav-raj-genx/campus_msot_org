import { ThemeToggle } from "@/components/ui/theme-toggle";

export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-2xl flex-col justify-center gap-4 px-6 py-16">
      <ThemeToggle className="self-end" />
      <p className="text-sm font-medium tracking-wide text-accent-text uppercase">
        Mirai School of Technology
      </p>
      <h1 className="text-3xl font-semibold sm:text-4xl">Campus MSOT: under construction</h1>
      <p className="text-base text-text-muted">
        The new campus portal is being built. There is nothing to sign in to yet, and no student
        information is available on this site.
      </p>
    </main>
  );
}
