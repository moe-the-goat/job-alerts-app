"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

export async function changeLearning(action: "on" | "off" | "reset", revision: string, changed: string) {
  if (!["on", "off", "reset"].includes(action) || !revision || !changed) return null;
  const client = await createClient();
  const { data: { user }, error: authError } = await client.auth.getUser();
  if (!user || authError) return null;
  const patch = action === "reset"
    ? { learning_revision: crypto.randomUUID() }
    : { search_learning_enabled: action === "on" };
  const { data, error } = await client.from("preferences").update(patch)
    .eq("user_id", user.id).eq("learning_revision", revision).eq("learning_changed_at", changed)
    .select("search_learning_enabled,learning_revision,learning_changed_at").maybeSingle();
  if (error || !data) return null;
  revalidatePath("/preferences");
  revalidatePath("/dashboard/feedback");
  return {
    enabled: data.search_learning_enabled as boolean,
    revision: data.learning_revision as string,
    changed: data.learning_changed_at as string,
  };
}
