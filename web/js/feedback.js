// Wishes and questions that people send from the assistant to Nils. Table feedback, see supabase/migrations/0004_feedback.sql.
import { supabase } from "./db.js?v=1.3.113";
import { VERSION } from "./version.js?v=1.3.113";

const ok = ({ data, error, count }) => { if (error) throw error; return data ?? count; };

// null while the table is not set up, otherwise whether this account may read all wishes. Asked once per visit.
let admin;
export const feedbackAdmin = () => admin ??= supabase.rpc("is_app_admin").then(({ data, error }) => { if (error) { admin = undefined; return null; } return data === true; }, () => { admin = undefined; return null; });

export const sendFeedback = async (text) => ok(await supabase.from("feedback").insert({ text: String(text).trim().slice(0, 1000), version: VERSION }));
export const openFeedback = async () => ok(await supabase.from("feedback").select("id", { count: "exact", head: true }).eq("done", false));
export const listFeedback = async () => ok(await supabase.from("feedback").select("id,email,text,version,done,created_at").order("done").order("created_at", { ascending: false }).limit(200));
export const markFeedback = async (id, done) => ok(await supabase.from("feedback").update({ done }).eq("id", id));
export const ownFeedback = async (uid) => ok(await supabase.from("feedback").select("text,version,done,created_at").eq("user_id", uid).order("created_at"));
