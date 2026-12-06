import Link from "next/link";

type Props = { heading: string; text: string; next: string };

export function SignInPrompt({ heading, text, next }: Props) {
  return (
    <div className="flex max-w-lg flex-col items-start gap-4">
      <h1 className="text-3xl">{heading}</h1>
      <p className="text-muted">{text}</p>
      <div className="flex flex-wrap gap-3">
        <Link href={`/sign-in?next=${encodeURIComponent(next)}`} className="btn btn-primary">
          Sign in
        </Link>
        <Link href={`/sign-up?next=${encodeURIComponent(next)}`} className="btn btn-quiet">
          Create an account
        </Link>
      </div>
    </div>
  );
}
