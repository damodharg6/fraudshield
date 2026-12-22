import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import "../index.css";
import { Desk } from "./Desk";
import { PracticeSystem } from "./practice";
import { ServerSystem } from "./server";
import type { FraudSystem } from "./system";

const isPublicSite = import.meta.env.MODE === "site";
// One time only, also when React starts the page twice during development.
const opening: Promise<FraudSystem> = isPublicSite ? PracticeSystem.open() : ServerSystem.open();

function Page() {
  const [system, setSystem] = useState<FraudSystem | null>(null);
  const [problem, setProblem] = useState("");

  useEffect(() => {
    opening.then(setSystem, (error: Error) => setProblem(error.message));
  }, []);

  return (
    <>
      <header className="mx-auto flex max-w-[88rem] flex-wrap items-baseline justify-between gap-x-8 gap-y-1 px-4 py-6 sm:px-8">
        <h1 className="text-3xl">FraudShield review desk</h1>
        <p>
          {isPublicSite
            ? "Practice version: the real model runs in your browser, on simulated payments. "
            : "Live version, connected to the services on this computer. "}
          <a className="link" href="index.html">
            About the project
          </a>
        </p>
      </header>
      <main>
        {system ? (
          <Desk system={system} />
        ) : (
          <p role="status" className="px-4 sm:px-8">
            {problem ? `The desk could not start. ${problem}. Reload the page to try again.` : "Loading the model, about 2 MB…"}
          </p>
        )}
      </main>
    </>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Page />
  </StrictMode>,
);
