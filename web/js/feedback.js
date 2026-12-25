// Wishes and questions that people send from the assistant to Nils. Table feedback, see supabase/migrations/0004_feedback.sql.
import { supabase } from "./db.js?v=1.3.126";
import { VERSION } from "./version.js?v=1.3.126";

const ok = ({ data, error }) => { if (error) throw error; return data; };

// null while the table is not set up, otherwise true or false. Asked once per visit. The wishes of all users are on admin.html.
let admin;
export const feedbackAdmin = () => admin ??= supabase.rpc("is_app_admin").then(({ data, error }) => { if (error) { admin = undefined; return null; } return data === true; }, () => { admin = undefined; return null; });

export const sendFeedback = async (text) => ok(await supabase.from("feedback").insert({ text: String(text).trim().slice(0, 1000), version: VERSION }));
export const ownFeedback = async (uid) => ok(await supabase.from("feedback").select("text,version,done,created_at").eq("user_id", uid).order("created_at"));
