import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { AnalysisSession } from "@/lib/types";
import { hashSessionToken, safeEqualHex } from "@/lib/security/rate-limiter";

/**
 * Isolated server-only Supabase persistence adapter.
 *
 * Security invariants:
 * - Uses SUPABASE_SERVICE_ROLE_KEY strictly on the server (never exposed to client).
 * - Requires a valid per-session secret token matching `session_token_hash` before
 *   reading or updating any persisted session (prevents cross-session access).
 * - Never touches GRATO Games or any hardcoded project URL.
 */

let cachedClient: SupabaseClient | null = null;

export function isSupabaseConfigured(): boolean {
  return Boolean(
    process.env.SUPABASE_URL?.trim() &&
      process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  );
}

function getAdminClient(): SupabaseClient {
  if (!isSupabaseConfigured()) {
    throw new Error("Supabase environment variables are not configured.");
  }
  if (!cachedClient) {
    cachedClient = createClient(
      process.env.SUPABASE_URL!.trim(),
      process.env.SUPABASE_SERVICE_ROLE_KEY!.trim(),
      {
        auth: {
          autoRefreshToken: false,
          persistSession: false,
        },
      }
    );
  }
  return cachedClient;
}

export async function saveSessionToSupabase(
  session: AnalysisSession,
  rawSessionToken: string
): Promise<{ saved: boolean; error?: string }> {
  if (!isSupabaseConfigured()) {
    return { saved: false, error: "Supabase not configured" };
  }

  try {
    const supabase = getAdminClient();
    const tokenHash = hashSessionToken(rawSessionToken);

    // Check ownership if session already exists
    const { data: existing } = await supabase
      .from("analysis_sessions")
      .select("id, session_token_hash")
      .eq("id", session.id)
      .maybeSingle();

    if (existing && !safeEqualHex(existing.session_token_hash, tokenHash)) {
      return { saved: false, error: "Unauthorized session token" };
    }

    // 1. Upsert session row
    const { error: sessionErr } = await supabase
      .from("analysis_sessions")
      .upsert(
        {
          id: session.id,
          session_token_hash: tokenHash,
          title: session.title,
          mode: session.mode,
          meta_json: session.meta,
          brief_json: session.brief,
          updated_at: session.updatedAt,
        },
        { onConflict: "id" }
      );
    if (sessionErr) return { saved: false, error: sessionErr.message };

    // 2. Original request (insert-only once per session so it stays immutable)
    if (!existing) {
      await supabase.from("original_requests").insert({
        session_id: session.id,
        raw_text: session.originalRequest,
      });
    }

    // 3. Upsert requirements
    if (session.claims.length > 0) {
      const claimRows = session.claims.map((c) => ({
        id: `${session.id}:${c.id}`,
        session_id: session.id,
        claim_code: c.id,
        description: c.description,
        exact_quote: c.exactQuote,
        quote_verified: c.quoteVerified,
        char_start: c.charStart,
        char_end: c.charEnd,
        category: c.category,
        proposed_classification: c.proposedClassification,
        classification: c.classification,
        confirmation_source: c.confirmationSource,
        support_assessment_json: c.supportAssessment,
        risk_flags_json: c.riskFlags,
        uncertainty_reason: c.uncertaintyReason,
        origin: c.origin,
        linked_fork_code: c.linkedForkId,
        human_note: c.humanNote,
        updated_at: c.updatedAt,
      }));
      await supabase
        .from("requirements")
        .upsert(claimRows, { onConflict: "id" });
    }

    // 4. Upsert interpretation forks & readings
    if (session.forks.length > 0) {
      const forkRows = session.forks.map((f) => ({
        id: `${session.id}:${f.id}`,
        session_id: session.id,
        fork_code: f.id,
        title: f.title,
        source_phrase: f.sourcePhrase,
        char_start: f.charStart,
        char_end: f.charEnd,
        quote_verified: f.quoteVerified,
        kind: f.kind,
        status: f.status,
        differing_dimensions_json: f.differingDimensions,
        depends_on_json: f.dependsOnForkIds,
        dependent_ids_json: f.dependentForkIds,
        priority_json: f.priority,
        scenarios_json: f.scenarios,
        merged_notes_json: f.mergedNotes,
        client_question: f.clientQuestion,
        selected_reading_code: f.selectedReadingId,
        custom_answer_text: f.customAnswerText,
        client_reply: f.clientReply,
        client_reply_at: f.clientReplyAt,
        reopened_reason: f.reopenedReason,
        origin: f.origin,
      }));
      await supabase
        .from("interpretation_forks")
        .upsert(forkRows, { onConflict: "id" });

      const readingRows = session.forks.flatMap((f) =>
        f.readings.map((r) => ({
          id: `${session.id}:${f.id}:${r.id}`,
          fork_id: `${session.id}:${f.id}`,
          session_id: session.id,
          reading_code: r.id,
          label: r.label,
          summary: r.summary,
          assumption: r.assumption,
          is_discarded: r.isDiscarded,
          discard_reason: r.discardReason,
          merged_from_json: r.mergedFromIds,
          dimensions_json: r.dimensions,
          status: r.status,
          rejected_reason: r.rejectedReason,
        }))
      );
      if (readingRows.length > 0) {
        await supabase
          .from("readings")
          .upsert(readingRows, { onConflict: "id" });
      }
    }

    // 5. Append-only client decisions
    if (session.decisions.length > 0) {
      const decisionRows = session.decisions.map((d) => ({
        id: d.id,
        session_id: session.id,
        fork_code: d.forkId,
        missing_item_code: d.missingItemId,
        claim_code: d.claimId,
        action_type: d.actionType,
        selected_reading_code: d.selectedReadingId,
        rejected_reading_codes_json: d.rejectedReadingIds,
        client_reply_text: d.clientReplyText,
        human_approver: d.humanApprover,
        rationale: d.rationale,
        created_at: d.timestamp,
      }));
      await supabase
        .from("client_decisions")
        .upsert(decisionRows, { onConflict: "id", ignoreDuplicates: true });
    }

    // 6. Append-only decision history (ignore duplicates by id; DB trigger prevents updates/deletes)
    if (session.history.length > 0) {
      const historyRows = session.history.map((h) => ({
        id: h.id,
        session_id: session.id,
        seq: h.seq,
        event_type: h.eventType,
        target_type: h.targetType,
        target_code: h.targetId,
        target_label: h.targetLabel,
        previous_state: h.previousState,
        new_state: h.newState,
        evidence: h.evidence,
        actor: h.actor,
        actor_label: h.actorLabel,
        created_at: h.timestamp,
      }));
      await supabase
        .from("decision_history")
        .upsert(historyRows, { onConflict: "id", ignoreDuplicates: true });
    }

    return { saved: true };
  } catch (err) {
    return {
      saved: false,
      error: err instanceof Error ? err.message : "Database write failed",
    };
  }
}

export async function loadSessionFromSupabase(
  sessionId: string,
  rawSessionToken: string
): Promise<{ session: AnalysisSession | null; unauthorized?: boolean; error?: string }> {
  if (!isSupabaseConfigured()) {
    return { session: null, error: "Supabase not configured" };
  }

  try {
    const supabase = getAdminClient();
    const tokenHash = hashSessionToken(rawSessionToken);

    const { data: sess, error: sessErr } = await supabase
      .from("analysis_sessions")
      .select("*")
      .eq("id", sessionId)
      .maybeSingle();

    if (sessErr) return { session: null, error: sessErr.message };
    if (!sess) return { session: null };
    if (!safeEqualHex(sess.session_token_hash, tokenHash)) {
      return { session: null, unauthorized: true };
    }

    const [reqRes, claimsRes, forksRes, readingsRes, decisionsRes, historyRes] =
      await Promise.all([
        supabase
          .from("original_requests")
          .select("raw_text")
          .eq("session_id", sessionId)
          .single(),
        supabase
          .from("requirements")
          .select("*")
          .eq("session_id", sessionId)
          .order("claim_code", { ascending: true }),
        supabase
          .from("interpretation_forks")
          .select("*")
          .eq("session_id", sessionId)
          .order("fork_code", { ascending: true }),
        supabase.from("readings").select("*").eq("session_id", sessionId),
        supabase
          .from("client_decisions")
          .select("*")
          .eq("session_id", sessionId)
          .order("created_at", { ascending: true }),
        supabase
          .from("decision_history")
          .select("*")
          .eq("session_id", sessionId)
          .order("seq", { ascending: true }),
      ]);

    const readingsByFork = new Map<string, typeof readingsRes.data>();
    for (const r of readingsRes.data ?? []) {
      const list = readingsByFork.get(r.fork_id) ?? [];
      list.push(r);
      readingsByFork.set(r.fork_id, list);
    }

    const reconstructed: AnalysisSession = {
      id: sess.id,
      title: sess.title,
      originalRequest: reqRes.data?.raw_text ?? "",
      mode: sess.mode,
      createdAt: sess.created_at,
      updatedAt: sess.updated_at,
      meta: { ...sess.meta_json, persistenceMode: "supabase" },
      claims: (claimsRes.data ?? []).map((c) => ({
        id: c.claim_code,
        description: c.description,
        exactQuote: c.exact_quote,
        quoteVerified: c.quote_verified,
        charStart: c.char_start,
        charEnd: c.char_end,
        matchCount: c.quote_verified ? 1 : 0,
        category: c.category,
        proposedClassification: c.proposed_classification,
        classification: c.classification,
        confirmationSource: c.confirmation_source,
        supportAssessment: c.support_assessment_json,
        riskFlags: c.risk_flags_json,
        uncertaintyReason: c.uncertainty_reason,
        origin: c.origin,
        linkedForkId: c.linked_fork_code,
        editedFrom: null,
        humanNote: c.human_note,
        createdAt: c.created_at,
        updatedAt: c.updated_at,
      })),
      forks: (forksRes.data ?? []).map((f) => ({
        id: f.fork_code,
        title: f.title,
        sourcePhrase: f.source_phrase,
        charStart: f.char_start,
        charEnd: f.char_end,
        quoteVerified: f.quote_verified,
        linkedClaimId: null,
        kind: f.kind,
        readings: (readingsByFork.get(f.id) ?? []).map((r) => ({
          id: r.reading_code,
          label: r.label,
          summary: r.summary,
          assumption: r.assumption,
          isDiscarded: r.is_discarded,
          discardReason: r.discard_reason,
          mergedFromIds: r.merged_from_json ?? [],
          dimensions: r.dimensions_json,
          status: r.status,
          rejectedReason: r.rejected_reason,
        })),
        mergedNotes: f.merged_notes_json ?? [],
        scenarios: f.scenarios_json ?? [],
        differingDimensions: f.differing_dimensions_json ?? [],
        dependsOnForkIds: f.depends_on_json ?? [],
        dependentForkIds: f.dependent_ids_json ?? [],
        priority: f.priority_json,
        clientQuestion: f.client_question,
        status: f.status,
        selectedReadingId: f.selected_reading_code,
        customAnswerText: f.custom_answer_text,
        clientReply: f.client_reply,
        clientReplyAt: f.client_reply_at,
        reopenedReason: f.reopened_reason,
        origin: f.origin,
        parentDecisionId: null,
      })),
      missingItems: [],
      decisions: (decisionsRes.data ?? []).map((d) => ({
        id: d.id,
        forkId: d.fork_code,
        missingItemId: d.missing_item_code,
        claimId: d.claim_code,
        actionType: d.action_type,
        selectedReadingId: d.selected_reading_code,
        rejectedReadingIds: d.rejected_reading_codes_json ?? [],
        clientReplyText: d.client_reply_text,
        humanApprover: d.human_approver,
        rationale: d.rationale,
        timestamp: d.created_at,
      })),
      history: (historyRes.data ?? []).map((h) => ({
        id: h.id,
        seq: h.seq,
        timestamp: h.created_at,
        eventType: h.event_type,
        targetType: h.target_type,
        targetId: h.target_code,
        targetLabel: h.target_label,
        previousState: h.previous_state,
        newState: h.new_state,
        evidence: h.evidence,
        actor: h.actor,
        actorLabel: h.actor_label,
      })),
      brief: sess.brief_json,
    };

    return { session: reconstructed };
  } catch (err) {
    return {
      session: null,
      error: err instanceof Error ? err.message : "Database read failed",
    };
  }
}
