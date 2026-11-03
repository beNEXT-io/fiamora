import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/auth";
import { readConsoleGateway, readConsoleHome } from "@/modules/platform";
import { Card, RecordList } from "@/app/o/_components/shared";
import { Toned } from "@/app/o/_components/toned";
import { num } from "@/app/o/_components/words";
import { consoleAt } from "./_components/console-reads";
import { CONSOLE_WORDS, gatewayCard, queueRows } from "./_components/words";

/**
 * THE CONSOLE'S HOME (SPEC-0005 R1a, stop 5; the charter's P-1): the gateway
 * per instance — the Desk's findings, then the evidence page's rows: the
 * version pair, the pulse and its age, the watcher (the halt, amber, with its
 * block and sentence), the replica root and the last synced block — the queue
 * across every operator in five numbers, the operators' count with the way to
 * them, and the live platform seats' count (the seats' page is R1b's). Every
 * number counted in the request that draws it.
 *
 * Rendered on demand, never prerendered: it is the platform's state now.
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function ConsoleHomePage() {
  const session = await getSession();
  if (!session) redirect("/sign-in");
  if (!(await consoleAt(session.userId))) notFound();

  const [home, gateway] = await Promise.all([readConsoleHome(session.userId), readConsoleGateway(session.userId)]);
  const now = new Date();

  return (
    <main className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold tracking-tight">{CONSOLE_WORDS.section}</h1>

      <Card title={CONSOLE_WORDS.gateway}>
        {gateway.instances.length === 0 ? (
          <p className="text-amber-800">{CONSOLE_WORDS.noInstance}</p>
        ) : (
          gateway.instances.map((instance) => {
            const card = gatewayCard(instance, now);
            return (
              <section key={card.instance} aria-label={card.instance} className="flex flex-col gap-2">
                <h3 className="font-semibold">{card.instance}</h3>
                {card.findings.length > 0 ? (
                  <ul className="flex flex-col gap-1">
                    {card.findings.map((finding) => (
                      <li key={finding} className="text-amber-800">
                        {finding}
                      </li>
                    ))}
                  </ul>
                ) : null}
                <RecordList rows={card.rows.map((row) => [row.key, <Toned key={row.key} line={row} />] as const)} />
              </section>
            );
          })
        )}
      </Card>

      <Card title={CONSOLE_WORDS.queue}>
        <RecordList rows={queueRows(gateway.queue)} keyWidth="w-40" />
      </Card>

      <Card
        title={CONSOLE_WORDS.operatorsCard}
        aside={
          <a href="/console/operators" className="underline underline-offset-4">
            {CONSOLE_WORDS.operators}
          </a>
        }
      >
        <p className="text-2xl font-semibold">{num(home.operators)}</p>
      </Card>

      <Card title={CONSOLE_WORDS.platformSeats}>
        <p className="text-2xl font-semibold">{num(home.platformSeats)}</p>
      </Card>
    </main>
  );
}
