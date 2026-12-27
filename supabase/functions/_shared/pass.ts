// Schalter und Stand des Passes. Regeln stehen in passrules.ts, Tabellen und Zählung in Migration 0010.
// Secret PAYWALL=on schaltet die Bezahlschranke für alle ein. Ohne Secret gilt sie nur in der Testversion, dort mit Probekäufen.
import { admin } from "./crypto.ts";
import type { PassState } from "./passrules.ts";
import { isTest } from "./stage.ts";

export const mode = (): "" | "on" | "test" => (Deno.env.get("PAYWALL") === "on" ? "on" : isTest() ? "test" : "");

/** Stand eines Kontos. null: keine Bezahlschranke. Wirft, wenn sie an ist und der Stand nicht zu lesen ist. */
export async function passState(uid: string, job = ""): Promise<PassState | null> {
  const m = mode();
  if (!m) return null;
  const { data, error } = await admin().rpc("pass_state", { p_user: uid, p_job: String(job).slice(0, 60), p_test: m === "test" });
  if (!error) return data as PassState;
  console.log("pass_state", error.code ?? "", error.message);
  // Solange Migration 0010 fehlt, läuft die Testversion wie bisher
  if (m === "test" && error.code === "PGRST202") return null;
  throw new Error("pass_state failed");
}

/** Bewerbung auf den Pass schreiben. Ein Fehler hält die fertige Antwort nicht auf. */
export async function unlockJob(uid: string, job: string): Promise<void> {
  const { error } = await admin().rpc("unlock_job", { p_user: uid, p_job: job.slice(0, 60), p_test: mode() === "test" });
  if (error) console.log("unlock_job", error.code ?? "", error.message);
}
