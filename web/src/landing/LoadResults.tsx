import results from "./results.json";

interface Test {
  per_second: number;
  seconds: number;
  sent: number;
  accepted: number;
  saved: number;
  decided: number;
  decided_by_rules: number;
  decision_ms: { median: number; p99: number; max: number };
}
interface Load {
  speed: { machine: string; steps: Test[] };
  failures: { stopped: Record<string, Test & { off_for_seconds: number }> };
  slowest_run: number;
}

const NAMES: Record<string, string> = {
  "model-service": "The model",
  "decision-service": "The decision service",
  redis: "Redis",
  kafka: "Kafka",
};
const FAST_ENOUGH_MS = 1000;
const count = (value: number) => value.toLocaleString("en-US");

/** The page shows this part only after the load test was run. */
export function LoadResults() {
  const load = results.load as Load | null;
  if (!load) return null;
  const best = load.speed.steps.findLast((step) => step.decision_ms.p99 <= FAST_ENOUGH_MS);
  const stopped = Object.entries(load.failures.stopped);
  const lost = stopped.reduce((sum, [, test]) => sum + test.accepted - test.decided, 0);
  return (
    <section>
      <h2 className="text-4xl">We switched its parts off</h2>
      <div className="mt-5 grid gap-x-16 gap-y-4 text-lg lg:grid-cols-2">
        <p>
          While {stopped[0]![1].per_second} payments a second kept coming, one part after the other was killed and
          started again. {lost === 0 ? "Not one accepted payment was lost." : `${lost} accepted payments were lost.`}
        </p>
        {best && (
          <p>
            With everything running, it handled {best.per_second} payments a second on one machine. Half of the
            decisions took less than {Math.ceil(best.decision_ms.median)} milliseconds, and 99 of 100 less than{" "}
            {Math.ceil(best.decision_ms.p99)}.
            {load.slowest_run < best.per_second && ` On a slower day of the same service it managed ${load.slowest_run}.`}
          </p>
        )}
      </div>
      <div className="sheet sheet-APPROVE mt-8 overflow-x-auto px-5 pb-4 sm:px-8">
        <table className="number w-full min-w-[40rem] text-left">
          <thead>
            <tr className="align-bottom">
              {["Killed", "Off for", "Accepted", "Decided", "Decided by rules", "Longest wait"].map((name) => (
                <th key={name} scope="col" className="py-3 pr-4">
                  {name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {stopped.map(([part, test]) => (
              <tr key={part} className="border-t border-line">
                <th scope="row" className="py-3 pr-4">
                  {NAMES[part] ?? part}
                </th>
                <td className="pr-4">{test.off_for_seconds} seconds</td>
                <td className="pr-4">{count(test.accepted)}</td>
                <td className="pr-4">{count(test.decided)}</td>
                <td className="pr-4">{count(test.decided_by_rules)}</td>
                <td>{(test.decision_ms.max / 1000).toFixed(1)} seconds</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-4">Measured on: {load.speed.machine}.</p>
    </section>
  );
}
