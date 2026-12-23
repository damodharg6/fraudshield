import { Heading, Line, Slip } from "../paper";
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
  const columns: { name: string; value: (test: Test & { off_for_seconds: number }) => string }[] = [
    { name: "Off for", value: (test) => `${test.off_for_seconds} seconds` },
    { name: "Accepted", value: (test) => count(test.accepted) },
    { name: "Decided", value: (test) => count(test.decided) },
    { name: "Decided by rules", value: (test) => count(test.decided_by_rules) },
    { name: "Longest wait", value: (test) => `${(test.decision_ms.max / 1000).toFixed(1)} seconds` },
  ];
  return (
    <section>
      <Heading>We switched its parts off</Heading>
      <p>
        While {stopped[0]![1].per_second} payments a second kept coming, one part after the other was killed and started
        again. {lost === 0 ? "Not one accepted payment was lost." : `${lost} accepted payments were lost.`}
      </p>
      <Slip wide="54rem" side={1} isStapled className="my-12">
        <table className="hidden w-full text-left sm:table">
          <thead>
            <tr className="align-bottom leading-tight">
              <th scope="col" className="pb-2">
                Killed
              </th>
              {columns.map(({ name }) => (
                <th key={name} scope="col" className="pb-2 pl-3 text-right">
                  {name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {stopped.map(([part, test]) => (
              <tr key={part} className="dotted">
                <th scope="row" className="py-2.5">
                  {NAMES[part] ?? part}
                </th>
                {columns.map(({ name, value }) => (
                  <td key={name} className="py-2.5 pl-3 text-right">
                    {value(test)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        <div className="space-y-5 sm:hidden">
          {stopped.map(([part, test]) => (
            <div key={part}>
              <h3>Killed: {NAMES[part] ?? part}</h3>
              <dl>
                {columns.map(({ name, value }) => (
                  <Line key={name} name={name}>
                    {value(test)}
                  </Line>
                ))}
              </dl>
            </div>
          ))}
        </div>
      </Slip>
      {best && (
        <>
          <h3>With everything running, on one machine</h3>
          <dl>
            <Line name="Payments a second">{best.per_second}</Line>
            <Line name="Half of the decisions took less than">{Math.ceil(best.decision_ms.median)} ms</Line>
            <Line name="99 of 100 took less than">{Math.ceil(best.decision_ms.p99)} ms</Line>
            {load.slowest_run < best.per_second && (
              <Line name="On a slower day, payments a second">{load.slowest_run}</Line>
            )}
          </dl>
        </>
      )}
      <p className="mt-4">
        Measured on: {load.speed.machine}. The “slower day” was another run on the same service.
      </p>
    </section>
  );
}
