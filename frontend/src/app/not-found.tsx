import Link from "next/link";

export default function NotFound() {
  return (
    <div className="flex max-w-lg flex-col items-start gap-4">
      <h1 className="text-3xl">This page is off the trail</h1>
      <p className="text-muted">The product or brand may have been removed, or the link has a typo.</p>
      <Link href="/" className="btn btn-primary">
        Go to the home page
      </Link>
    </div>
  );
}
