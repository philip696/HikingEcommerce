import { stockNote } from "@/lib/format";

export function StockNote({ stock }: { stock: number }) {
  const note = stockNote(stock);
  return (
    <p className={`text-sm font-semibold ${note.low ? "text-ember" : "text-muted"}`}>{note.text}</p>
  );
}
