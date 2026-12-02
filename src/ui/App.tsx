import { useCallback, useRef, useState, useEffect } from "react";
import { analyzePlan, parsePlanText } from "../core";
import type { PlanAnalysis } from "../core/types";
import { Analyzer } from "./components/Analyzer";
import { Footer } from "./components/Footer";
import { Header } from "./components/Header";
import { Hero } from "./components/Hero";
import { HowItWorks } from "./components/HowItWorks";
import { Report } from "./components/Report";
import { RuleCatalog } from "./components/RuleCatalog";

interface InputError {
  message: string;
  hint?: string;
}

export default function App() {
  const [analysis, setAnalysis] = useState<PlanAnalysis | null>(null);
  const [sourceName, setSourceName] = useState<string>("");
  const [error, setError] = useState<InputError | null>(null);
  const reportRef = useRef<HTMLDivElement>(null);

  const analyze = useCallback((text: string, name: string) => {
    const parsed = parsePlanText(text);
    if (!parsed.ok) {
      setError({ message: parsed.error, hint: parsed.hint });
      setAnalysis(null);
      return;
    }
    try {
      setAnalysis(analyzePlan(parsed.plan));
      setSourceName(name);
      setError(null);
    } catch (failure) {
      setError({
        message: "The plan could not be analysed.",
        hint: failure instanceof Error ? failure.message : undefined,
      });
      setAnalysis(null);
    }
  }, []);

  useEffect(() => {
    if (analysis) {
      reportRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [analysis]);

  return (
    <div className="min-h-screen bg-ink">
      <a
        href="#analyze"
        className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-[60] focus:rounded-md focus:bg-chalk focus:px-3 focus:py-1.5 focus:text-[12px] focus:text-ink"
      >
        Skip to analyzer
      </a>

      <Header />

      <main>
        <Hero />

        <Analyzer
          onAnalyze={analyze}
          onError={setError}
          error={error}
          sourceName={sourceName || null}
        />

        <div ref={reportRef}>
          {analysis ? (
            <Report
              analysis={analysis}
              sourceName={sourceName}
              onReset={() => {
                setAnalysis(null);
                setError(null);
                document.getElementById("analyze")?.scrollIntoView({ behavior: "smooth" });
              }}
            />
          ) : null}
        </div>

        <HowItWorks />
        <RuleCatalog />
      </main>

      <Footer />
    </div>
  );
}
