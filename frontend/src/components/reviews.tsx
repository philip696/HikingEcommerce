"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";

import { api, ApiError } from "@/lib/api";
import { formatDate, reviewLabel } from "@/lib/format";
import type { ReviewList } from "@/lib/types";

import { useSession } from "./session";
import { Stars } from "./stars";

type Props = { productId: string; initial: ReviewList };

export function Reviews({ productId, initial }: Props) {
  const { user, ready } = useSession();
  const [data, setData] = useState(initial);
  const [myKey, setMyKey] = useState<{ sub: string; key: string } | null>(null);
  const alreadyReviewed = !!user && myKey?.sub === user.sub && data.reviews.some((r) => r.authorKey === myKey.key);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    crypto.subtle
      .digest("SHA-256", new TextEncoder().encode(user.sub))
      .then((digest) => {
        const key = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
        if (!cancelled) setMyKey({ sub: user.sub, key });
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [user]);

  return (
    <section aria-labelledby="reviews-heading" id="reviews" className="flex flex-col gap-6">
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <h2 id="reviews-heading" className="text-2xl">
          Reviews
        </h2>
        {data.reviewCount > 0 ? (
          <p className="flex items-center gap-2 text-muted">
            <Stars rating={data.avgRating} size="md" />
            <span className="tabular">
              {data.avgRating.toFixed(1)} out of 5, {reviewLabel(data.reviewCount)}
            </span>
          </p>
        ) : (
          <p className="text-muted">No reviews yet.</p>
        )}
      </div>

      <div className="grid gap-10 lg:grid-cols-[1fr_22rem]">
        <ul className="flex flex-col">
          {data.reviews.map((review) => (
            <li key={review.authorKey} className="flex flex-col gap-1.5 border-b border-hairline py-5 first:pt-0">
              <div className="flex items-center gap-3">
                <Stars rating={review.rating} />
                <span className="sr-only">{review.rating} out of 5</span>
                <h3 className="font-semibold">{review.title}</h3>
              </div>
              <p className="max-w-prose">{review.body}</p>
              <p className="text-sm text-muted">
                {review.authorName}, {formatDate(review.createdAt)}
              </p>
            </li>
          ))}
          {data.reviews.length === 0 && (
            <li className="text-muted">Bought this or tried it on the trail? Be the first to review it.</li>
          )}
        </ul>

        <div>
          {!ready ? null : !user ? (
            <p className="text-muted">
              <Link
                href={`/sign-in?next=${encodeURIComponent(`/products/${productId}`)}`}
                className="font-semibold text-pine underline"
              >
                Sign in
              </Link>{" "}
              to write a review.
            </p>
          ) : alreadyReviewed ? (
            <p className="text-muted">Thanks, your review is posted.</p>
          ) : (
            <ReviewForm
              productId={productId}
              onPosted={(next) =>
                setData((current) => ({
                  reviews: [next.review, ...current.reviews],
                  avgRating: next.avgRating,
                  reviewCount: next.reviewCount,
                }))
              }
            />
          )}
        </div>
      </div>
    </section>
  );
}

type FormProps = {
  productId: string;
  onPosted: (result: Awaited<ReturnType<typeof api.submitReview>>) => void;
};

function ReviewForm({ productId, onPosted }: FormProps) {
  const [rating, setRating] = useState(0);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const title = String(form.get("title") || "").trim();
    const body = String(form.get("body") || "").trim();
    if (!rating) return setError("Choose a rating from 1 to 5 stars.");
    if (!title || !body) return setError("Add a title and a few words about the product.");
    setError("");
    setSaving(true);
    try {
      onPosted(await api.submitReview(productId, { rating, title, body }));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not post the review. Try again.");
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
      <h3 className="text-lg">Write a review</h3>
      <fieldset className="flex flex-col gap-1">
        <legend className="mb-1 text-sm text-muted">Rating</legend>
        <div className="flex">
          {[1, 2, 3, 4, 5].map((value) => (
            <label key={value} className="grid size-11 cursor-pointer place-items-center rounded-lg has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-pine">
              <input
                type="radio"
                name="rating"
                value={value}
                checked={rating === value}
                onChange={() => setRating(value)}
                className="sr-only"
              />
              <span className="sr-only">{value === 1 ? "1 star" : `${value} stars`}</span>
              <svg viewBox="0 0 20 20" className="size-7" aria-hidden="true">
                <path
                  d="M10 1.8l2.5 5.2 5.7.8-4.1 4 1 5.6L10 14.7l-5.1 2.7 1-5.6-4.1-4 5.7-.8Z"
                  fill={value <= rating ? "var(--color-pine)" : "none"}
                  stroke={value <= rating ? "var(--color-pine)" : "var(--color-hairline)"}
                  strokeWidth="1.4"
                  strokeLinejoin="round"
                />
              </svg>
            </label>
          ))}
        </div>
      </fieldset>
      <label className="flex flex-col gap-1 text-sm text-muted">
        Title
        <input name="title" maxLength={120} required className="field text-base" />
      </label>
      <label className="flex flex-col gap-1 text-sm text-muted">
        Review
        <textarea name="body" maxLength={2000} required rows={5} className="field py-3 text-base" />
      </label>
      {error && (
        <p role="alert" className="text-sm font-semibold">
          {error}
        </p>
      )}
      <button type="submit" className="btn btn-primary" disabled={saving}>
        {saving ? "Posting review" : "Post review"}
      </button>
    </form>
  );
}
