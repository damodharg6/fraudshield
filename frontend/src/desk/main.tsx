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

  const name = (
    <header className="desk-name">
      <h1 className="text-[2.5rem]">Review desk</h1>
      <p className="mt-1">
        {isPublicSite
          ? "FraudShield, practice version: the real model runs in your browser, on simulated payments. "
          : "FraudShield, live version, connected to the services on this computer. "}
        <a className="link whitespace-nowrap" href="index.html">
          About the project
        </a>
      </p>
    </header>
  );
  return (
    <main className="desk">
      {system ? (
        <Desk system={system}>{name}</Desk>
      ) : (
        <>
          {name}
          <div aria-hidden="true" className="machine-back" />
          <div className="machine">
            <p role="status" className="led text-lg">
              {problem
                ? `The desk could not start. ${problem}. Reload the page to try again.`
                : "Loading the model, about 1 MB…"}
            </p>
          </div>
        </>
      )}
    </main>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Page />
  </StrictMode>,
);
