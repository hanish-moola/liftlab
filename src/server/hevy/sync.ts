import { and, eq, inArray } from "drizzle-orm";
import type { Workout } from "../../core/types";
import { hevyForUser } from "../auth/connection";
import type { Database } from "../db";
import { connections, exercises, sets, webhookEvents, workouts } from "../db/schema";
import type { Tx } from "../live/accounts";
import { awards, settle } from "../live/settle";
import { loadState, lockConnection } from "../live/state";
import { HevyRequestError, type HevyEvent, type HevyWorkout } from "./client";

type Template = typeof exercises.$inferSelect;
type Api = ReturnType<typeof hevyForUser>;

async function templatesFor(api: Api, lifterId: string, templates: Map<string, Template>,
  batch: HevyWorkout[], catalog: boolean) {
  const incoming = [];
  if (catalog) {
    for (let page = 1; ; page++) {
      const response = await api.templates(page);
      incoming.push(...response.exercise_templates);
      if (page >= response.page_count) break;
    }
  }
  const known = new Set([...templates.keys(), ...incoming.map(t => t.id)]);
  for (const workout of batch) {
    for (const { exercise_template_id: id } of workout.exercises) {
      if (known.has(id)) continue;
      known.add(id);
      const template = await api.template(id).catch(error => {
        if (error instanceof HevyRequestError && error.status === 404) return null;
        throw error;
      });
      if (!template) {
        console.warn("Hevy exercise template returned 404. Skipping its sets.");
        continue;
      }
      if (template.id !== id) throw new Error("Invalid exercise template");
      incoming.push(template);
    }
  }
  return incoming.map(t => ({
    lifterId, templateId: t.id, title: t.title, type: t.type, primaryMuscle: t.primary_muscle_group ?? null,
  }));
}

// Allowlist fields at the boundary, including on edits. Workout and exercise
// instance titles, notes, media and other free text never reach a query.
async function replace(tx: Tx, lifterId: string, w: HevyWorkout, templates: Map<string, Template>): Promise<Workout> {
  const { id } = w;
  await tx.delete(workouts).where(and(eq(workouts.lifterId, lifterId), eq(workouts.id, id)));
  const startTime = new Date(w.start_time);
  const updatedAt = new Date(w.updated_at);
  const createdAt = w.created_at ? new Date(w.created_at) : null;
  await tx.insert(workouts).values({ lifterId, id, startTime, updatedAt, createdAt });
  // A deleted custom template (404) has no reliable exercise type.
  const rows = w.exercises.filter(e => templates.has(e.exercise_template_id)).flatMap(e => e.sets.map(s => ({
    lifterId, workoutId: id, id: `${e.index}:${s.index}`, templateId: e.exercise_template_id,
    type: s.type, weightKg: s.weight_kg, reps: s.reps,
  })));
  if (rows.length) await tx.insert(sets).values(rows);
  return {
    lifterId, id, startTime: +startTime, updatedAt: +updatedAt, createdAt: +(createdAt ?? updatedAt),
    sets: rows.map(row => ({ ...row, exercise: templates.get(row.templateId)! })),
  };
}

async function poll(api: Api, since: Date | null) {
  const events: HevyEvent[] = [];
  // Allow for clock skew and delayed visibility. Versions and tombstones dedupe replays.
  const from = since ? new Date(+since - 5 * 60_000).toISOString() : undefined;
  for (let page = 1; ; page++) {
    const response = await api.events(page, from);
    events.push(...response.events);
    if (page >= response.page_count) return events.reverse();
  }
}

export async function sync(db: Database, lifterId: string, workoutId?: string) {
  const api = hevyForUser(db, lifterId);
  const where = eq(connections.userId, lifterId);
  const existing = await db.select().from(exercises).where(eq(exercises.lifterId, lifterId));
  let templates = new Map(existing.map(t => [t.templateId, t]));
  let restarted = false;
  for (;;) {
    const [cursor] = await db.select().from(connections).where(where);
    if (!cursor) return;
    const { syncPage, eventsSince } = cursor;
    const started = new Date(Date.now());
    const page = syncPage ? await api.workouts(syncPage) : null;
    const more = page && page.page < page.page_count;
    const expected = page && !more ? (await api.count()).workout_count : null;
    const events = more ? [] : await poll(api, eventsSince ?? started);
    const ids = events.map(e => e.type === "updated" ? e.workout.id : e.id);
    // A retry may overlap a previous feed page or arrive after deletion.
    // Never restore a deleted workout from an older snapshot or webhook.
    const check = [...ids, ...(page?.workouts ?? []).map(w => w.id)];
    if (workoutId) check.push(workoutId);
    const removed = check.length ? await db.select().from(webhookEvents).where(and(
      eq(webhookEvents.userId, lifterId), eq(webhookEvents.type, "deleted"), inArray(webhookEvents.workoutId, check),
    )) : [];
    const deleted = new Set(removed.map(e => e.workoutId));
    if (!more && workoutId && !ids.includes(workoutId) && !deleted.has(workoutId)) {
      const workout = await api.workout(workoutId);
      if (workout.id !== workoutId) throw new Error("Invalid workout");
      events.push({ type: "updated", workout });
    }
    const history = (page?.workouts ?? []).filter(w => !deleted.has(w.id));
    const batch = [...history, ...events.flatMap(e => e.type === "updated" ? [e.workout] : [])];
    const incoming = await templatesFor(api, lifterId, templates, batch, syncPage === 1);
    const available = incoming.length ? new Map(templates) : templates;
    for (const row of incoming) available.set(row.templateId, row);

    // No network under row locks. If a competing worker advanced the cursor,
    // refetch from its checkpoint instead of committing stale snapshots.
    const result = await db.transaction(async tx => {
      const current = await lockConnection(tx, lifterId);
      if (!current) return "done";
      if (current.syncPage !== syncPage || current.eventsSince?.getTime() !== eventsSince?.getTime()) return "retry";
      if (incoming.length) await tx.insert(exercises).values(incoming).onConflictDoNothing();
      for (const w of history) await replace(tx, lifterId, w, available);
      if (more) {
        await tx.update(connections).set({
          syncPage: page.page + 1,
          eventsSince: eventsSince ?? started,
        }).where(where);
        return "next";
      }

      const state = await loadState(tx, lifterId);
      for (const event of events) {
        const id = event.type === "updated" ? event.workout.id : event.id;
        if (deleted.has(id)) continue;
        const previous = state.history.find(w => w.id === id);
        let occurredAt: number;
        if (event.type === "deleted") {
          deleted.add(id);
          await tx.insert(webhookEvents).values({ userId: lifterId, type: "deleted", workoutId: id }).onConflictDoNothing();
          if (!previous) continue;
          occurredAt = event.deleted_at ? Date.parse(event.deleted_at) : state.now;
          await tx.delete(workouts).where(and(eq(workouts.lifterId, lifterId), eq(workouts.id, id)));
          state.history = state.history.filter(w => w.id !== id);
        } else {
          occurredAt = Date.parse(event.workout.updated_at);
          if (previous && previous.updatedAt >= occurredAt) continue;
          const workout = await replace(tx, lifterId, event.workout, available);
          state.history = [...state.history.filter(w => w.id !== id), workout];
        }
        const kind = event.type === "deleted" ? "delete" : previous ? "edit" : "sync";
        // Settle before applying the next revision, even when the poll was late.
        await settle(tx, state, { kind, workoutId: id, occurredAt, id: JSON.stringify([id, occurredAt]) });
        if (event.type === "updated") {
          await awards(tx, state, current.hevyUserId, Date.parse(event.workout.start_time));
        }
      }
      // A deletion can shift an unseen workout onto an already imported page.
      // Compare after applying deletions, while new lines are still blocked.
      if (expected !== null && state.history.length < expected) {
        if (!restarted) {
          await tx.update(connections).set({ syncPage: 1, eventsSince: started }).where(where);
          return "restart";
        }
        console.warn("Hevy workout count still exceeds listed history after retry. Accepting the import.");
      }
      await settle(tx, state);
      await tx.update(connections).set({ syncPage: null, eventsSince: started }).where(where);
      return "done";
    });
    if (result === "retry") continue;
    if (result === "done") return;
    if (result === "restart") restarted = true;
    templates = available;
  }
}
