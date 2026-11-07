import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/auth";
import { readConsoleGateway, readConsoleHome } from "@/modules/platform";
import { Card, RecordList } from "@/app/o/_components/shared";
import { TonedRow } from "@/app/o/_components/toned";
import { consoleAt } from "./_components/console-reads";
import { CardRows } from "./_components/card-rows";
import { CONSOLE_PATHS, CONSOLE_WORDS, gatewayCard, platformCard, queueCard } from "./_components/words";

/**
 * THE CONSOLE'S HOME (SPEC-0005 R1a, stop 5; R1b, stops 1–3; the charter's
 * P-1): three cards, in the founder's sentences.
 *
 *   - THE GATEWAY, one block per continuous worker: the version pair, the
 *     pulse, the watcher, the registers and their two ages — the evidence
 *     page's own rows, each finding amber in its own row (addendum 1, B).
 *   - THE QUEUE across every operator: queued, running, failed with the next
 *     retry, stopped — a row of its own (console chore 1, addendum 3, A) —
 *     awaiting a mediator, the oldest queued, the failures of the last 24
 *     hours with the way to them.
 *   - THE PLATFORM: operators, assets, marketplaces, people, the live
 *     platform seats and the last operator created, with the way to the
 *     Operators register.
 *
 * Every number counted in the request that draws it; rendered on demand,
 * never prerendered: it is the platform's state now.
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
                <RecordList keyWidth="w-40" rows={card.rows.map((row) => [row.key, <TonedRow key={row.key} row={row} />] as const)} />
              </section>
            );
          })
        )}
      </Card>

      <Card title={CONSOLE_WORDS.queue}>
        <CardRows rows={queueCard(gateway.queue, now)} />
      </Card>

      <Card
        title={CONSOLE_WORDS.platformCard}
        aside={
          <a href={CONSOLE_PATHS.operators} className="underline underline-offset-4">
            {CONSOLE_WORDS.operators}
          </a>
        }
      >
        <CardRows rows={platformCard(home)} />
      </Card>
    </main>
  );
}
