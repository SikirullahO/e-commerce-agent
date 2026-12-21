"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/session";
import { forgetMemory } from "@/repositories/memory";

export async function forgetNote(form: FormData) {
  const user = await requireUser("/memory");
  const noteId = z.string().uuid().safeParse(form.get("noteId"));
  if (noteId.success) await forgetMemory(user.id, noteId.data);
  revalidatePath("/memory");
}
