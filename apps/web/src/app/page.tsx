export default function Home() {
  return (
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col justify-center gap-4 p-8">
      <h1 className="text-3xl font-semibold tracking-tight">Fiamora</h1>
      <p className="text-neutral-600">
        MVP scaffold. Start with <code>docs/specs/SPEC-0001-tracer-slice.md</code> and the demo
        script in <code>docs/demo-script.md</code>. Architecture rules live in{" "}
        <code>CLAUDE.md</code> and <code>docs/adr/</code>.
      </p>
    </main>
  );
}
