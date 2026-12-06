"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";

/** One message and a Retry button for a home section whose data did not load. */
export function SectionError({ message }: { readonly message: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <div role="alert" className="flex flex-col items-start gap-4 py-6">
      <p className="text-lg">{message}</p>
      <button
        type="button"
        className="btn btn-primary"
        disabled={pending}
        onClick={() => startTransition(() => router.refresh())}
      >
        {pending ? "Retrying" : "Retry"}
      </button>
    </div>
  );
}
