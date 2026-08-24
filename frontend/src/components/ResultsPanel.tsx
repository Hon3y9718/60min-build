import type { AnalyzeResult, QueryResponse, QueryResultItem } from "../api/types";

type ResultsPanelProps = {
  response: QueryResponse | null;
  error: string | null;
};

function isOkResult(result: QueryResultItem): result is AnalyzeResult & { status: "ok" } {
  return result.status === "ok";
}

function formatResultForCopy(result: AnalyzeResult): string {
  const lines = [`Document: ${result.originalName} (${result.documentId})`, `Question: ${result.question}`, ""];
  if (result.findings.length === 0) {
    lines.push("No findings for this document.");
  } else {
    for (const finding of result.findings) {
      lines.push(`[${finding.type}] ${finding.label}: ${finding.value}`);
      lines.push(`  Evidence: "${finding.evidence}"`);
      lines.push(`  Confidence: ${finding.confidence}`);
      lines.push("");
    }
  }
  return lines.join("\n");
}

function handleCopy(result: AnalyzeResult) {
  void navigator.clipboard.writeText(formatResultForCopy(result));
}

export function ResultsPanel({ response, error }: ResultsPanelProps) {
  if (error) {
    return (
      <section className="panel" aria-labelledby="results-heading">
        <h2 id="results-heading">3. Findings</h2>
        <p className="query-error" role="alert">
          {error}
        </p>
      </section>
    );
  }

  if (!response) {
    return (
      <section className="panel" aria-labelledby="results-heading">
        <h2 id="results-heading">3. Findings</h2>
        <p className="panel-hint">Ask a question to see findings here, grouped by source document.</p>
      </section>
    );
  }

  return (
    <section className="panel" aria-labelledby="results-heading">
      <h2 id="results-heading">3. Findings</h2>
      <p className="panel-hint">Question: {response.question}</p>

      {response.results.map((result) => (
        <div key={result.documentId} className="result-card" data-testid="result-card">
          {isOkResult(result) ? (
            <>
              <div className="result-header">
                <h3>{result.originalName}</h3>
                <button type="button" onClick={() => handleCopy(result)}>
                  Copy
                </button>
              </div>
              {result.truncated && (
                <p className="result-warning">
                  This document was too long to analyze in full; results are based on the first{" "}
                  {result.chunkCount} chunk(s) only.
                </p>
              )}
              {result.findings.length === 0 ? (
                <p className="panel-hint">No findings for this document.</p>
              ) : (
                <table className="findings-table">
                  <thead>
                    <tr>
                      <th>Type</th>
                      <th>Label</th>
                      <th>Value</th>
                      <th>Evidence</th>
                      <th>Confidence</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.findings.map((finding, index) => (
                      <tr key={index}>
                        <td>{finding.type}</td>
                        <td>{finding.label}</td>
                        <td>{finding.value}</td>
                        <td className="evidence-cell">&ldquo;{finding.evidence}&rdquo;</td>
                        <td>{finding.confidence}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </>
          ) : (
            <p className="query-error" role="alert">
              {result.documentId}: {result.error}
            </p>
          )}
        </div>
      ))}
    </section>
  );
}
