import type { Metadata } from "next";
import { Trash2 } from "lucide-react";
import { forgetNote } from "@/app/actions/memory";
import { requireUser } from "@/lib/session";
import { listMemory, MAX_MEMORY_NOTES, type MemoryNote } from "@/repositories/memory";

export const metadata: Metadata = { title: "What the assistants remember" };

function Notes({ title, notes }: { title: string; notes: MemoryNote[] }) {
  return (
    <section className="card space-y-3 p-5">
      <h2 className="font-semibold">
        {title} <span className="text-sm font-normal text-slate-500">({notes.length} of {MAX_MEMORY_NOTES})</span>
      </h2>
      {notes.length === 0 ? (
        <p className="text-sm text-slate-500">Nothing remembered yet.</p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {notes.map((note) => (
            <li key={note.id} className="flex items-center justify-between gap-3 py-2 text-sm">
              <span>
                <span className="mr-2 rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-600">{note.topic}</span>
                {note.note}
              </span>
              <form action={forgetNote}>
                <input type="hidden" name="noteId" value={note.id} />
                <button type="submit" className="flex items-center gap-1 text-slate-500 hover:text-red-600" aria-label={`Forget: ${note.note}`}>
                  <Trash2 size={16} aria-hidden /> Forget
                </button>
              </form>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default async function MemoryPage() {
  const user = await requireUser("/memory");
  const notes = await listMemory(user.id);
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold">What the assistants remember</h1>
        <p className="mt-1 text-sm text-slate-600">
          Preferences you told the assistants, used in later conversations. Personal details are never kept. You can also ask an
          assistant to forget something.
        </p>
      </div>
      <Notes title="Shopping agent" notes={notes.filter((note) => note.agent === "shopping")} />
      {user.shopName && <Notes title="Business assistant" notes={notes.filter((note) => note.agent === "seller")} />}
    </div>
  );
}
