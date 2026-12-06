"use client";

import { useEffect } from "react";

export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="flex max-w-lg flex-col items-start gap-4" role="alert">
      <h1 className="text-3xl">The store did not load</h1>
      <p className="text-muted">
        The catalog service did not answer. Check your connection, then retry.
      </p>
      <button type="button" className="btn btn-primary" onClick={() => retry()}>
        Retry
      </button>
    </div>
  );
}
